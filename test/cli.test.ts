import { lstat, mkdir, readFile, symlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { hookOutput } from '../src/cli/hooks.js'
import { planInit, withSection, type InitEnvironment } from '../src/cli/init.js'
import { Store } from '../src/server/store.js'
import { arrive, pin, sampleFlow, tempProject } from './helpers.js'

describe('Claude Code hooks', () => {
  it('Stop hands over a new comment once and then lets the turn end', async () => {
    const root = await tempProject()
    const store = new Store(root)
    await store.publish(await sampleFlow(root))
    await store.approve('onboarding', 'signup', 1)
    await store.createComment('onboarding', pin())
    expect(await hookOutput('stop', { cwd: root })).toBeUndefined()
    await store.sendAll('onboarding')
    expect(await hookOutput('prompt', { cwd: root })).toMatch(/new comments from the person on the canvas \(1\)/)

    const output = JSON.parse((await hookOutput('stop', { cwd: root, stop_hook_active: false }))!)
    expect(output.decision).toBe('block')
    expect(output.reason).toContain('The button should be full width')
    // No server here: the marks come straight from the files.
    expect(output.reason).toContain('onboarding (signup)')
    expect(await hookOutput('stop', { cwd: root, stop_hook_active: true })).toBeUndefined()
    expect(await hookOutput('prompt', { cwd: root })).toBeUndefined()
  })

  it('say nothing about a comment that came with the repository', async () => {
    const root = await tempProject()
    const store = new Store(root)
    await store.publish(await sampleFlow(root))
    await arrive(store)
    expect(await hookOutput('stop', { cwd: root })).toBeUndefined()
    expect(await hookOutput('prompt', { cwd: root })).toBeUndefined()
  })

  it('stay silent in a project without Flowpin', async () => {
    expect(await hookOutput('stop', { cwd: await tempProject() })).toBeUndefined()
  })
})

describe('init', () => {
  const environment = (root: string, patch: Partial<InitEnvironment> = {}): InitEnvironment => ({
    root,
    command: ['flowpin'],
    hasClaude: true,
    hasCodex: true,
    claudeRegistered: true,
    ...patch,
  })

  it('writes nothing by itself, keeps other settings, offers nothing the second time', async () => {
    const root = await tempProject()
    const settingsFile = path.join(root, '.claude/settings.local.json')
    await mkdir(path.dirname(settingsFile))
    const mine = { permissions: { allow: ['Bash(ls)'] }, hooks: { Stop: [{ hooks: [{ type: 'command', command: 'say done' }] }] } }
    await writeFile(settingsFile, JSON.stringify(mine))
    await writeFile(path.join(root, '.gitignore'), 'node_modules')
    await writeFile(path.join(root, 'AGENTS.md'), '# My project\n')

    const { changes } = await planInit(environment(root))
    expect(await readFile(path.join(root, '.gitignore'), 'utf8')).toBe('node_modules')
    for (const change of changes) await change.apply()

    expect(await readFile(path.join(root, '.gitignore'), 'utf8')).toMatch(/^node_modules\n\n[\s\S]*\.flowpin\/crops\/\n$/)
    expect(await readFile(path.join(root, '.gitignore'), 'utf8')).toContain('\n.claude/settings.local.json\n')
    const settings = JSON.parse(await readFile(settingsFile, 'utf8'))
    expect(settings.permissions).toEqual(mine.permissions)
    expect(settings.hooks.Stop).toHaveLength(2)
    expect(settings.hooks.Stop[1].hooks[0].command).toBe('flowpin hook stop')
    expect(settings.hooks.UserPromptSubmit[0].hooks[0].command).toBe('flowpin hook prompt')
    expect(await readFile(path.join(root, '.codex/config.toml'), 'utf8')).toMatch(/tool_timeout_sec = 300/)
    expect(await readFile(path.join(root, 'AGENTS.md'), 'utf8')).toMatch(/^# My project\n\n<!-- flowpin:start -->\n## Flowpin/)
    expect(await readFile(path.join(root, '.claude/skills/flowpin/SKILL.md'), 'utf8')).toMatch(/^---\nname: flowpin/)

    expect((await planInit(environment(root))).changes).toEqual([])
  })

  it('offers nothing the second time when the command has no “flowpin” in it', async () => {
    const env = environment(await tempProject(), { command: ['/usr/bin/node', '/work/tools/dist/cli/index.js'], hasCodex: false })
    for (const change of (await planInit(env)).changes) await change.apply()
    expect((await planInit(env)).changes).toEqual([])
  })

  it.skipIf(process.platform === 'win32')('updates AGENTS.md through a link to CLAUDE.md, which stays a link', async () => {
    const root = await tempProject()
    await writeFile(path.join(root, 'CLAUDE.md'), '# Rules\n')
    await symlink('CLAUDE.md', path.join(root, 'AGENTS.md'))
    const { changes } = await planInit(environment(root, { hasClaude: false }))
    for (const change of changes) await change.apply()
    expect((await lstat(path.join(root, 'AGENTS.md'))).isSymbolicLink()).toBe(true)
    expect(await readFile(path.join(root, 'CLAUDE.md'), 'utf8')).toMatch(/^# Rules\n\n<!-- flowpin:start -->/)
  })

  it.skipIf(process.platform === 'win32')("doesn't follow a .gitignore link out of the project, and says so", async () => {
    const root = await tempProject()
    const secret = path.join(await tempProject(), 'private')
    await writeFile(secret, 'private words')
    await symlink(secret, path.join(root, '.gitignore'))
    const { changes, notes } = await planInit(environment(root))
    expect(changes.map((change) => change.where)).not.toContain('.gitignore')
    expect(changes.map((change) => change.preview).join()).not.toContain('private words')
    expect(notes).toContainEqual(expect.stringMatching(/^\.gitignore is a link that leads out of the project/))
    for (const change of changes) await change.apply()
    expect(await readFile(secret, 'utf8')).toBe('private words')
  })

  it('registers MCP in Claude Code with a command, without npx', async () => {
    const { changes } = await planInit(environment(await tempProject(), { claudeRegistered: false, hasCodex: false }))
    const mcp = changes.find((change) => change.preview.startsWith('claude mcp add'))!
    expect(mcp.preview).toBe('claude mcp add flowpin -- flowpin mcp --wait-timeout 110\n')
  })

  it('updates its own AGENTS.md section and leaves the rest alone', () => {
    const text = 'before\n\n<!-- flowpin:start -->\nold\n<!-- flowpin:end -->\n\nafter\n'
    expect(withSection(text, '<!-- flowpin:start -->\nnew\n<!-- flowpin:end -->\n')).toBe(text.replace('old', 'new'))
  })
})

describe('flowpin capture', () => {
  it('--node together with --list is an error, not a silently dropped --node', async () => {
    const { argv, exitCode } = process
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    onTestFinished(() => {
      Object.assign(process, { argv, exitCode })
      error.mockRestore()
    })
    process.argv = ['node', 'flowpin', 'capture', 'web', 'http://localhost', '--node', 'home', '--list', 'screens.json']
    await import('../src/cli/index.js')
    await vi.waitFor(() => expect(error).toHaveBeenCalledWith(expect.stringMatching(/^--node and --list don’t work together/)))
    expect(process.exitCode).toBe(1)
  })
})

describe('npm run demo', () => {
  it('imports only what the build has', async () => {
    const script = await readFile(new URL('../examples/demo/publish.mjs', import.meta.url), 'utf8')
    const imports = [...script.matchAll(/^import \{ (.+) \} from '\.\.\/\.\.\/dist\/(.+)\.js'$/gm)]
    expect(imports).toHaveLength(script.split('/dist/').length - 1)
    expect(imports).not.toHaveLength(0)
    for (const [, names, file] of imports) {
      const source = new URL(`../src/${file}.ts`, import.meta.url)
      const built = (await import(/* @vite-ignore */ source.href)) as Record<string, unknown>
      for (const name of names!.split(', ')) expect(built[name], `${name} from ${file}`).toBeDefined()
    }
  })
})
