#!/usr/bin/env node
import path from 'node:path'
import { parseArgs, type ParseArgsConfig } from 'node:util'
import type { CaptureResult } from '../adapters/types.js'
import { UserError } from '../server/errors.js'
import { findProjectRoot, projectPaths } from '../server/project.js'
import { shareFileName } from '../shared/api.js'
import type { Shot } from './capture.js'

const HELP = `Flowpin: a canvas of app flows with comments, for Claude Code and Codex

  flowpin init [--yes]             set up a project: MCP, hooks, skill. Asks about every change
  flowpin serve [--port N]         start the canvas and print the link
  flowpin serve --stop             stop this project’s server
  flowpin mcp [--wait-timeout S]   the MCP server over stdio, started by the agent
  flowpin hook stop | prompt       Claude Code hooks
  flowpin wait [--minutes N]       wait until the person clicks “Send to agent” and print the comments.
                                   The agent runs it in the background and ends its turn: the command wakes it up
  flowpin comments [--open] [--flow ID] [--json]
                                   comments without MCP; doesn’t change statuses
  flowpin capture web URL --node ID [options]
      --viewport 390x844   screen size              --theme light|dark|both
      --selector CSS       capture one element      --wait-for CSS   wait for an element
      --full-page          the whole page           --delay MS       wait before the screenshot
      --locale en-US       browser language         --fixture        the screen shows test data
      --do 'click ELEMENT' an action before the screenshot; repeat it for more, they run in order:
                           click, fill ELEMENT => TEXT, press Enter, hover, scroll 600, wait 500
      --hotspot ELEMENT    where this element is on the screenshot, in %, for the hotspot of a transition; can be repeated
      --theme-store localStorage:theme=light,dark
                           where the app keeps its theme (or cookie:…); to make it permanent, use capture.theme in config.json
      --no-login           capture without the saved sign-in
  flowpin capture web [URL] --list FILE.json [options]
                                   many screens at once: [{ "node": "welcome", "url": "/welcome", "do": ["click …"] }]
  flowpin login URL [--forget]     sign in to the app once, in a window that opens, to capture screens behind a sign-in
  flowpin export FLOW [--iteration N] [--comments] [--out FILE]
                                   the flow as one view-only HTML file, to share it`

function options<T extends NonNullable<ParseArgsConfig['options']>>(args: string[], spec: T) {
  try {
    return parseArgs({ args, options: spec, allowPositionals: true, strict: true })
  } catch (error) {
    throw new UserError(error instanceof Error ? error.message : String(error))
  }
}

async function main([command, ...args]: string[]): Promise<void> {
  switch (command) {
    case 'serve':
      return serve(args)
    case 'mcp': {
      const { runMcp, DEFAULT_WAIT_SEC } = await import('../mcp/server.js')
      const { values } = options(args, { 'wait-timeout': { type: 'string' } })
      const timeout = values['wait-timeout']
      return runMcp({
        root: findProjectRoot(process.env.CLAUDE_PROJECT_DIR || undefined),
        waitLimitSec: timeout === undefined ? DEFAULT_WAIT_SEC : positive(timeout, '--wait-timeout'),
      })
    }
    case 'init': {
      const { runInit } = await import('./init.js')
      const { values } = options(args, { yes: { type: 'boolean', short: 'y', default: false } })
      return runInit(findProjectRoot(), { yes: values.yes })
    }
    case 'hook': {
      const { runHook } = await import('./hooks.js')
      if (args[0] === 'stop' || args[0] === 'prompt') return runHook(args[0])
      throw new UserError('There are two hooks: hook stop and hook prompt')
    }
    case 'wait':
      return wait(args)
    case 'comments':
      return comments(args)
    case 'capture':
      return capture(args)
    case 'login':
      return login(args)
    case 'export':
      return exportFlow(args)
    case undefined:
    case 'help':
    case '--help':
    case '-h':
      console.log(HELP)
      return
    default:
      throw new UserError(`Unknown command “${command}”\n\n${HELP}`)
  }
}

async function serve(args: string[]): Promise<void> {
  const { serveProject, stopServer } = await import('../server/instance.js')
  const { Store } = await import('../server/store.js')
  const { values } = options(args, { port: { type: 'string' }, stop: { type: 'boolean' } })
  const root = findProjectRoot()
  if (values.stop) {
    console.log((await stopServer(root)) ? 'Server stopped.' : 'This project’s server isn’t running.')
    return
  }
  const port = values.port === undefined ? (await new Store(root).config()).port : positive(values.port, '--port')
  const { address, server } = await serveProject(root, port)
  console.log(`${server ? 'The canvas is running' : 'The canvas is already running'}: ${address.canvasUrl}`)
  if (!server) return
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => void server.close().then(() => process.exit(0)))
  }
}

async function wait(args: string[]): Promise<void> {
  const { DEFAULT_WAIT_MIN, waitForComments, waitReport } = await import('./wait.js')
  const { values } = options(args, { minutes: { type: 'string' } })
  const minutes = values.minutes === undefined ? DEFAULT_WAIT_MIN : positive(values.minutes, '--minutes')
  console.log(waitReport(await waitForComments(findProjectRoot(), { minutes }), minutes))
}

async function comments(args: string[]): Promise<void> {
  const { findServer } = await import('../server/instance.js')
  const { Store } = await import('../server/store.js')
  const { AgentClient } = await import('../server/client.js')
  const { heldNote } = await import('../server/own.js')
  const { values } = options(args, {
    open: { type: 'boolean' },
    json: { type: 'boolean' },
    flow: { type: 'string' },
  })
  const root = findProjectRoot()
  const filter = { flowId: values.flow, status: values.open ? ('open' as const) : ('all' as const) }
  const { comments: list, held } = (await findServer(root))
    ? await new AgentClient(root).comments({ ...filter, acknowledge: false })
    : await new Store(root).feedback(filter, false)
  if (held) console.error(heldNote(held))
  if (values.json) {
    console.log(JSON.stringify(list, null, 2))
    return
  }
  if (list.length === 0) console.log(values.open ? 'No new comments.' : 'No comments.')
  for (const comment of list) {
    console.log(printable(`${comment.id}  ${comment.status}  ${comment.flowId} · ${comment.context.nodeTitle ?? ''}`))
    for (const message of comment.thread) {
      console.log(printable(`    ${message.author === 'human' ? 'You' : (message.name ?? 'Agent')}: ${message.text}`))
    }
  }
}

async function capture([adapter, ...args]: string[]): Promise<void> {
  if (adapter !== 'web') throw new UserError('There is only one adapter so far: flowpin capture web URL --node ID')
  const { captureList, captureShot, checkShot, readShots } = await import('./capture.js')
  const { launchBrowser } = await import('../adapters/browser.js')
  const { Store } = await import('../server/store.js')
  const { values, positionals } = options(args, {
    node: { type: 'string' },
    list: { type: 'string' },
    viewport: { type: 'string' },
    theme: { type: 'string' },
    'theme-store': { type: 'string' },
    locale: { type: 'string' },
    selector: { type: 'string' },
    'wait-for': { type: 'string' },
    delay: { type: 'string' },
    do: { type: 'string', multiple: true },
    hotspot: { type: 'string', multiple: true },
    'full-page': { type: 'boolean' },
    fixture: { type: 'boolean' },
    'no-login': { type: 'boolean' },
  })
  const url = positionals[0]
  const root = findProjectRoot()
  const config = await new Store(root).config()
  const flags = {
    viewport: values.viewport,
    theme: values.theme as Shot['theme'],
    themeStore: values['theme-store'],
    locale: values.locale,
    selector: values.selector,
    waitFor: values['wait-for'],
    delay: values.delay === undefined ? undefined : positive(values.delay, '--delay'),
    do: values.do,
    hotspots: values.hotspot,
    fullPage: values['full-page'],
    fixture: values.fixture,
    login: values['no-login'] ? false : undefined,
  }
  const warn = (warning: string) => console.error(`Warning: ${warning}`)

  if (values.list !== undefined) {
    if (values.node !== undefined) throw new UserError('--node and --list don’t work together: the list itself holds the screen ids')
    const shots = await readShots(values.list, flags, url)
    const result = await captureList(shots, root, config, (id, warning) => warn(`screen “${id}”: ${warning}`))
    console.log(JSON.stringify(result))
    for (const { id, error } of result.failed) console.error(`Screen “${id}” wasn’t captured: ${error}`)
    if (result.failed.length > 0) process.exitCode = 1
    return
  }

  if (!url || !URL.canParse(url)) throw new UserError('A page address is required: flowpin capture web http://localhost:3000 --node welcome')
  if (values.node === undefined) throw new UserError('--node is required: the screen id in the flow, in Latin letters')
  const shot = checkShot({ ...flags, node: values.node, url }, 'capture web')
  const browser = await launchBrowser()
  try {
    const { image, imageDark, warnings } = await captureShot(browser, shot, root, config)
    warnings.forEach(warn)
    const print = (result: CaptureResult) => ({ path: path.relative(root, result.path), width: result.width, height: result.height })
    const { hotspots } = image
    console.log(JSON.stringify(imageDark ? { image: print(image), imageDark: print(imageDark), hotspots } : { ...print(image), hotspots }))
  } finally {
    await browser.close()
  }
}

async function login(args: string[]): Promise<void> {
  const { forgetLogin, hasLoginOrigin, login: openLogin } = await import('../adapters/login.js')
  const { values, positionals } = options(args, { forget: { type: 'boolean' } })
  const url = positionals[0]
  if (!url || !URL.canParse(url) || !hasLoginOrigin(url)) {
    throw new UserError('An app address is required: flowpin login http://localhost:3000')
  }
  const paths = projectPaths(findProjectRoot())
  const { origin } = new URL(url)
  if (values.forget) {
    console.log((await forgetLogin(paths, url)) ? `The sign-in for ${origin} is deleted.` : `No saved sign-in for ${origin}.`)
    return
  }
  console.log(`Opening ${origin}. Sign in to the app and close the browser window. Screenshots will use this sign-in from now on.`)
  if (!(await openLogin(paths, url))) {
    throw new UserError('The sign-in wasn’t saved: the app stored nothing in the browser. Was the window closed before the sign-in finished?')
  }
  console.log(`Done. The sign-in stays on this computer and never gets into git. To delete it: flowpin login ${origin} --forget`)
}

async function exportFlow(args: string[]): Promise<void> {
  const { writeFileAtomic } = await import('../server/files.js')
  const { sharePage } = await import('../server/share.js')
  const { Store } = await import('../server/store.js')
  const { values, positionals } = options(args, {
    iteration: { type: 'string' },
    comments: { type: 'boolean', default: false },
    out: { type: 'string' },
  })
  const store = new Store(findProjectRoot())
  const flows = await store.listFlows()
  const flow = flows.find((item) => item.flowId === positionals[0])
  if (!flow) {
    throw new UserError(
      flows.length > 0
        ? `A flow id is required: flowpin export ${flows[0]!.flowId}. Available: ${flows.map((item) => item.flowId).join(', ')}`
        : 'This project has no flows yet',
    )
  }
  const iteration = values.iteration === undefined ? flow.latestIteration : positive(values.iteration, '--iteration')
  const out = path.resolve(values.out ?? shareFileName(flow.flowId, iteration))
  await writeFileAtomic(out, await sharePage(store, flow.flowId, iteration, { comments: values.comments }))
  console.log(`Done: ${out}`)
}

/** Without control characters: in a comment from someone else's repository they could hide lines or change the terminal. */
function printable(text: string): string {
  return text.replace(/[^\P{Cc}\n\t]/gu, '')
}

function positive(value: string, name: string): number {
  const number = Number(value)
  if (!Number.isInteger(number) || number <= 0) throw new UserError(`${name}: expected a whole number greater than zero`)
  return number
}

main(process.argv.slice(2)).catch((error: unknown) => {
  console.error(error instanceof UserError ? error.message : error)
  process.exitCode = 1
})
