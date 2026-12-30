import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readFile, realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'
import { createInterface } from 'node:readline/promises'
import { fileURLToPath } from 'node:url'
import { writeFileAtomic } from '../server/files.js'
import { ConfigSchema } from '../shared/schema.js'

/** Claude Code moves a tool call to the background after 2 minutes, so we wait less than that. */
const CLAUDE_WAIT_SEC = 110
/** For Codex, init raises the limit itself, in the same config block. */
const CODEX_WAIT_SEC = 280
const CODEX_TOOL_TIMEOUT_SEC = 300

const IGNORED = ['.flowpin/assets/', '.flowpin/captures/', '.flowpin/crops/']
/** Claude Code hides this file from git only when it makes it itself. Committed, the hooks would fail for teammates without flowpin. */
const CLAUDE_SETTINGS = '.claude/settings.local.json'

export interface Change {
  title: string
  /** Where the change goes: a path or a command. Shown to the person. */
  where: string
  /** What gets added. */
  preview: string
  apply: () => Promise<void>
}

export interface InitEnvironment {
  root: string
  /** How to run flowpin from the agents' configs. */
  command: string[]
  hasClaude: boolean
  hasCodex: boolean
  /** The MCP server is already registered in Claude Code for this project. */
  claudeRegistered: boolean
}

/** Collects the list of changes without writing anything. What is already set up doesn't get into the list. */
export async function planInit(env: InitEnvironment): Promise<{ changes: Change[]; notes: string[] }> {
  const changes: Change[] = []
  const notes: string[] = []
  const open = (name: string) => openProjectFile(env.root, name, notes)

  const config = await open('.flowpin/config.json')
  if (config?.text === '') {
    const text = `${JSON.stringify(ConfigSchema.parse({}), null, 2)}\n`
    changes.push({ title: 'Flowpin settings', where: config.name, preview: text, apply: () => config.write(text) })
  }

  const gitignore = await open('.gitignore')
  const lines = gitignore?.text.split('\n')
  const ignored = env.hasClaude ? [CLAUDE_SETTINGS, ...IGNORED] : IGNORED
  const missing = lines ? ignored.filter((line) => !lines.includes(line)) : []
  if (gitignore && missing.length > 0) {
    const block = `# Flowpin: images and personal settings stay out of git, the JSON of flows and comments is committed\n${missing.join('\n')}\n`
    changes.push(appendChange('Keep images and personal settings out of git', gitignore, block))
  }

  const skill = await readFile(fileURLToPath(new URL('../../skill/SKILL.md', import.meta.url)), 'utf8')

  if (env.hasClaude) {
    if (!env.claudeRegistered) {
      const args = ['mcp', 'add', 'flowpin', '--', ...env.command, 'mcp', '--wait-timeout', String(CLAUDE_WAIT_SEC)]
      changes.push({
        title: 'MCP server for Claude Code, only for this project and only for you',
        where: '~/.claude.json',
        preview: `claude ${args.join(' ')}\n`,
        apply: async () => void execFileSync('claude', args, { cwd: env.root, stdio: 'inherit' }),
      })
    }
    const settings = await open(CLAUDE_SETTINGS)
    if (settings) planClaudeHooks(settings, env.command, changes, notes)
    const skillFile = await open('.claude/skills/flowpin/SKILL.md')
    if (skillFile && skillFile.text !== skill) {
      changes.push({ title: 'Skill for Claude Code', where: skillFile.name, preview: skill, apply: () => skillFile.write(skill) })
    }
  } else {
    notes.push('Claude Code not found, skipping its setup')
  }

  if (env.hasCodex) {
    const codex = await open('.codex/config.toml')
    if (codex && !/^\s*\[mcp_servers\.(flowpin|"flowpin")\]/m.test(codex.text)) {
      const [command, ...args] = [...env.command, 'mcp', '--wait-timeout', String(CODEX_WAIT_SEC)]
      const block = [
        '[mcp_servers.flowpin]',
        `command = ${JSON.stringify(command)}`,
        `args = ${JSON.stringify(args)}`,
        '# wait_for_comments waits for the person for up to 280 s, while Codex cuts a tool off after 60 by default',
        `tool_timeout_sec = ${CODEX_TOOL_TIMEOUT_SEC}`,
        '',
      ].join('\n')
      changes.push(appendChange('MCP server for Codex in this project', codex, block))
      notes.push('Codex reads .codex/config.toml only in trusted projects: confirm the trust on the first run')
    }
    const agents = await open('AGENTS.md')
    const section = agentsSection(skill)
    const after = agents && withSection(agents.text, section)
    if (agents && after && after !== agents.text) {
      changes.push({
        title: agents.text.includes(SECTION_START) ? 'Update the Flowpin section for Codex' : 'Section for Codex',
        where: agents.name,
        preview: section,
        apply: () => agents.write(after),
      })
    }
  } else {
    notes.push('Codex not found, skipping its setup')
  }
  return { changes, notes }
}

interface ProjectFile {
  /** Relative to the project root. */
  name: string
  /** Empty when there is no file yet. */
  text: string
  write: (text: string) => Promise<void>
}

async function openProjectFile(root: string, name: string, notes: string[]): Promise<ProjectFile | undefined> {
  const file = await insideProject(root, path.join(root, name))
  if (!file) {
    notes.push(`${name} is a link that leads out of the project, so it was left alone`)
    return undefined
  }
  return { name, text: await readText(file), write: (text) => writeFileAtomic(file, text) }
}

/**
 * Where a file really is. AGENTS.md is often a link to CLAUDE.md, and writing over the link would turn it into a copy.
 * undefined: the link leads out of the project. In someone else's repository it could point at a private file, and init
 * would copy that file into the project.
 */
async function insideProject(root: string, file: string): Promise<string | undefined> {
  let found = file
  while (!existsSync(found)) found = path.dirname(found)
  const real = path.join(await realpath(found), path.relative(found, file))
  const inside = path.relative(await realpath(root), real)
  return inside.startsWith('..') || path.isAbsolute(inside) ? undefined : real
}

/** The personal settings file, not the shared one: for teammates without flowpin the hooks would fail on every turn. */
function planClaudeHooks(file: ProjectFile, flowpin: string[], changes: Change[], notes: string[]): void {
  let settings: { hooks?: Record<string, unknown[]> }
  try {
    settings = JSON.parse(file.text || '{}') as typeof settings
  } catch {
    notes.push(`${file.name} isn’t valid JSON, so the hooks weren’t added. Fix the file and run init again`)
    return
  }
  const command = flowpin.map(shellQuote).join(' ')
  const added: Record<string, unknown[]> = {}
  for (const [event, kind] of [['Stop', 'stop'], ['UserPromptSubmit', 'prompt']] as const) {
    const hook = `${command} hook ${kind}`
    const existing = JSON.stringify(settings.hooks?.[event] ?? [])
    // The same command, or a hook of another copy of flowpin.
    if (existing.includes(JSON.stringify(hook)) || (existing.includes('flowpin') && existing.includes(kind))) continue
    added[event] = [{ hooks: [{ type: 'command', command: hook, timeout: 15 }] }]
  }
  if (Object.keys(added).length === 0) return
  const hooks = { ...settings.hooks }
  for (const [event, entries] of Object.entries(added)) hooks[event] = [...(hooks[event] ?? []), ...entries]
  changes.push({
    title: 'Claude Code hooks: don’t end the turn while there are new comments, and remind about them',
    where: file.name,
    preview: `${JSON.stringify({ hooks: added }, null, 2)}\n`,
    apply: () => file.write(`${JSON.stringify({ ...settings, hooks }, null, 2)}\n`),
  })
}

const SECTION_START = '<!-- flowpin:start -->'
const SECTION_END = '<!-- flowpin:end -->'

/** The section for AGENTS.md: the same text as in SKILL.md, without the front matter and with headings one level lower. */
function agentsSection(skill: string): string {
  const body = skill.replace(/^---\n[\s\S]*?\n---\n/, '').trim().replace(/^#/gm, '##')
  return `${SECTION_START}\n${body}\n${SECTION_END}\n`
}

export function withSection(text: string, section: string): string {
  const start = text.indexOf(SECTION_START)
  const end = text.indexOf(SECTION_END)
  if (start >= 0 && end > start) {
    return text.slice(0, start) + section.trimEnd() + text.slice(end + SECTION_END.length)
  }
  return joinBlocks(text, section)
}

function appendChange(title: string, file: ProjectFile, block: string): Change {
  return { title, where: file.name, preview: block, apply: () => file.write(joinBlocks(file.text, block)) }
}

function joinBlocks(text: string, block: string): string {
  return text.trim() === '' ? block : `${text.trimEnd()}\n\n${block}`
}

async function readText(file: string): Promise<string> {
  return readFile(file, 'utf8').catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return ''
    throw error
  })
}

function shellQuote(value: string): string {
  return /^[\w./-]+$/.test(value) ? value : `'${value.replaceAll("'", `'\\''`)}'`
}

function onPath(command: string): boolean {
  return (process.env.PATH ?? '')
    .split(path.delimiter)
    .some((dir) => dir !== '' && ['', '.cmd', '.exe'].some((ext) => existsSync(path.join(dir, command + ext))))
}

async function detectEnvironment(root: string): Promise<InitEnvironment> {
  const claudeConfig = await readText(path.join(homedir(), '.claude.json'))
  let claudeRegistered = false
  try {
    const parsed = JSON.parse(claudeConfig || '{}') as {
      mcpServers?: Record<string, unknown>
      projects?: Record<string, { mcpServers?: Record<string, unknown> }>
    }
    claudeRegistered = Boolean(parsed.mcpServers?.flowpin ?? parsed.projects?.[root]?.mcpServers?.flowpin)
  } catch {
    // Someone else's file in an unfamiliar shape: assume the server isn't there, claude mcp add will tell.
  }
  return {
    root,
    // Only the command from this computer. Not npx: Flowpin isn't on npm, so a package with this name there would be someone else's.
    command: onPath('flowpin')
      ? ['flowpin']
      : [process.execPath, fileURLToPath(new URL('./index.js', import.meta.url))],
    hasClaude: onPath('claude'),
    hasCodex: onPath('codex'),
    claudeRegistered,
  }
}

export async function runInit(root: string, options: { yes: boolean }): Promise<void> {
  const { changes, notes } = await planInit(await detectEnvironment(root))
  console.log(`Flowpin in ${root}\n`)
  if (changes.length === 0) console.log('Everything is already set up.')

  const interactive = process.stdin.isTTY && process.stdout.isTTY
  const prompt = interactive && !options.yes ? createInterface({ input: process.stdin, output: process.stdout }) : undefined
  for (const [i, change] of changes.entries()) {
    console.log(`${i + 1}/${changes.length}  ${change.title}\n     ${change.where}\n`)
    console.log(change.preview.trimEnd().split('\n').map((line) => `  + ${line}`).join('\n'))
    if (!options.yes && !prompt) {
      console.log()
      continue
    }
    const answer = prompt ? (await prompt.question('\nApply? [y/N] ')).trim().toLowerCase() : 'y'
    if (!['y', 'yes'].includes(answer)) {
      console.log('Skipped.\n')
      continue
    }
    try {
      await change.apply()
      console.log('Done.\n')
    } catch (error) {
      console.error(`Failed: ${error instanceof Error ? error.message : String(error)}\n`)
      process.exitCode = 1
    }
  }
  prompt?.close()
  if (changes.length > 0 && !options.yes && !interactive) {
    console.log('The terminal isn’t interactive, so nothing was written. To apply everything: flowpin init --yes')
  }
  for (const note of notes) console.log(`• ${note}`)
}
