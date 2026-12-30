import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { closeSync, openSync } from 'node:fs'
import { readFile, rm } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import { TOKEN_HEADER } from '../shared/api.js'
import { UserError } from './errors.js'
import { readJson, writeJsonAtomic } from './files.js'
import { projectPaths } from './project.js'
import { projectToken, proofOf } from './security.js'
import { startServer, type RunningServer } from './server.js'

const Pid = z.number().int().positive()
const ServerInfo = z.object({ port: z.number(), pid: Pid })
const Proof = z.object({ proof: z.string() })
const Health = z.object({ root: z.string(), pid: Pid, url: z.string() })
const PORT_ATTEMPTS = 20

export interface ServerAddress {
  baseUrl: string
  canvasUrl: string
  token: string
  pid: number
}

async function probe(root: string, port: number, token: string): Promise<ServerAddress | undefined> {
  const baseUrl = `http://127.0.0.1:${port}`
  const get = async (route: string, headers?: Record<string, string>): Promise<unknown> =>
    (await fetch(`${baseUrl}/api/${route}`, { headers, signal: AbortSignal.timeout(2_000) })).json()
  try {
    // Any program can hold this port. The token goes only to the one that proves it already knows it.
    const question = randomUUID()
    const { proof } = Proof.parse(await get(`proof?question=${question}`))
    if (proof !== proofOf(token, port, question)) return undefined
    const health = Health.parse(await get('health', { [TOKEN_HEADER]: token }))
    return health.root === root ? { baseUrl, canvasUrl: health.url, token, pid: health.pid } : undefined
  } catch {
    return undefined
  }
}

/** Looks for this project's running server. Creates and starts nothing. */
export async function findServer(root: string): Promise<ServerAddress | undefined> {
  const paths = projectPaths(root)
  const info = await readJson(paths.serverInfo, ServerInfo).catch(() => undefined)
  const token = await readFile(paths.token, 'utf8').catch(() => undefined)
  return info && token ? probe(root, info.port, token.trim()) : undefined
}

/**
 * Starts the project's server. If the configured port is taken by another project, takes the next free one.
 * If this project's server is already running, returns its address.
 */
export async function serveProject(
  root: string,
  preferredPort: number,
): Promise<{ address: ServerAddress; server?: RunningServer }> {
  const running = await findServer(root)
  if (running) return { address: running }
  const paths = projectPaths(root)
  const token = await projectToken(paths)
  for (let port = preferredPort; port < preferredPort + PORT_ATTEMPTS; port++) {
    let server: RunningServer
    try {
      server = await startServer({ root, port, token })
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw error
      const same = await probe(root, port, token)
      if (same) return { address: same }
      continue
    }
    try {
      await writeJsonAtomic(paths.serverInfo, { port: server.port, pid: process.pid })
      const address = await probe(root, server.port, token)
      if (!address) throw new UserError('The server started but isn’t responding', 500)
      return { address, server }
    } catch (error) {
      // Left listening, it would keep the command from ending.
      await server.close()
      throw error
    }
  }
  throw new UserError(`Ports ${preferredPort}–${preferredPort + PORT_ATTEMPTS - 1} are taken. Change port in .flowpin/config.json`, 500)
}

/** Finds the project's server or starts it in the background. */
export async function ensureServer(root: string): Promise<ServerAddress> {
  const running = await findServer(root)
  if (running) return running

  const paths = projectPaths(root)
  await projectToken(paths)
  const log = openSync(paths.serverLog, 'a', 0o600)
  const cli = fileURLToPath(new URL('../cli/index.js', import.meta.url))
  const child = spawn(process.execPath, [cli, 'serve'], {
    cwd: root,
    detached: true,
    stdio: ['ignore', log, log],
  })
  child.unref()
  closeSync(log)

  for (let attempt = 0; attempt < 80; attempt++) {
    await delay(100)
    const address = await findServer(root)
    if (address) return address
  }
  throw new UserError(`The Flowpin server didn’t start. See the reason in ${paths.serverLog}`, 500)
}

export async function stopServer(root: string): Promise<boolean> {
  const running = await findServer(root)
  if (!running) return false
  process.kill(running.pid, 'SIGTERM')
  await rm(projectPaths(root).serverInfo, { force: true })
  return true
}
