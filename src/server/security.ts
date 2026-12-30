import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import type { IncomingMessage } from 'node:http'
import { TOKEN_HEADER } from '../shared/api.js'
import { privateFolder } from './files.js'
import type { ProjectPaths } from './project.js'

/** The token survives restarts, otherwise an open canvas tab would stop working. */
export async function projectToken(paths: ProjectPaths): Promise<string> {
  await privateFolder(paths.state)
  try {
    // wx: if two processes start at once, only one of them creates the token.
    const token = randomBytes(24).toString('base64url')
    await writeFile(paths.token, token, { flag: 'wx', mode: 0o600 })
    return token
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    return (await readFile(paths.token, 'utf8')).trim()
  }
}

/**
 * The server's answer to "do you know this project's token?", without showing the token. The port is part of it, so
 * another program can't pass the question on to the real server and answer with its words.
 */
export function proofOf(token: string, port: number, question: string): string {
  return createHmac('sha256', token).update(`${port} ${question}`).digest('hex')
}

/** DNS rebinding protection: a foreign site can point at 127.0.0.1, but Host and Origin give it away. */
export function isLocalRequest(request: IncomingMessage, port: number): boolean {
  const hosts = [`127.0.0.1:${port}`, `localhost:${port}`]
  if (!hosts.includes(request.headers.host ?? '')) return false
  const { origin } = request.headers
  return origin === undefined || hosts.some((host) => origin === `http://${host}`)
}

export function hasToken(request: IncomingMessage, url: URL, token: string): boolean {
  const given = request.headers[TOKEN_HEADER] ?? url.searchParams.get('token') ?? ''
  const a = Buffer.from(String(given))
  const b = Buffer.from(token)
  return a.length === b.length && timingSafeEqual(a, b)
}
