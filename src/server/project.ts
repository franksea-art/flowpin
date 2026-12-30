import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'

/**
 * The project root is the git root of the folder the command was run from.
 * Without git: the nearest parent folder with .flowpin/, otherwise the folder itself.
 */
export function findProjectRoot(cwd: string = process.cwd()): string {
  return gitRoot(cwd) ?? folderWithData(cwd) ?? path.resolve(cwd)
}

function gitRoot(cwd: string): string | undefined {
  try {
    return execFileSync('git', ['rev-parse', '--show-toplevel'], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    return undefined
  }
}

function folderWithData(cwd: string): string | undefined {
  for (let dir = path.resolve(cwd); ; dir = path.dirname(dir)) {
    if (existsSync(path.join(dir, '.flowpin'))) return dir
    if (dir === path.dirname(dir)) return undefined
  }
}

/**
 * What must never travel with the repository: the token, the log, the saved sign-ins. Anything inside the project can come
 * from git, prepared by someone else, so this is in the person's home folder. Every project has its own folder there.
 */
function stateFolder(root: string): string {
  const hash = createHash('sha256').update(root).digest('hex').slice(0, 12)
  return path.join(sharedState(), `${path.basename(root)}-${hash}`)
}

function sharedState(): string {
  return path.join(process.env.XDG_STATE_HOME || path.join(homedir(), '.local', 'state'), 'flowpin')
}

export function projectPaths(root: string) {
  const base = path.join(root, '.flowpin')
  const flows = path.join(base, 'flows')
  const state = stateFolder(root)
  return {
    root,
    base,
    config: path.join(base, 'config.json'),
    flows,
    flowMeta: (flowId: string) => path.join(flows, flowId, 'flow.json'),
    iterations: (flowId: string) => path.join(flows, flowId, 'iterations'),
    iteration: (flowId: string, n: number) =>
      path.join(flows, flowId, 'iterations', `${String(n).padStart(3, '0')}.json`),
    comments: (flowId: string) => path.join(flows, flowId, 'comments.json'),
    /** The screens the person marked "Looks good". */
    approvals: (flowId: string) => path.join(flows, flowId, 'approvals.json'),
    assets: path.join(base, 'assets'),
    captures: path.join(base, 'captures'),
    crops: path.join(base, 'crops'),
    /** The running server's token, port and log. Only the person can open this folder: see privateFolder. */
    state,
    token: path.join(state, 'token'),
    serverInfo: path.join(state, 'server.json'),
    serverLog: path.join(state, 'server.log'),
    /** See OwnComments. One list for all projects: a comment stays the person's own in another worktree of the repository. */
    ownComments: path.join(sharedState(), 'own-comments'),
    /** Who is waiting for comments in flowpin wait right now: the latest run replaces the previous one. */
    waitTicket: path.join(state, 'wait'),
    /** Saved sign-ins to apps, used for capturing: one file per address. */
    logins: path.join(state, 'logins'),
  }
}

export type ProjectPaths = ReturnType<typeof projectPaths>
