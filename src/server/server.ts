import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import { WebSocketServer } from 'ws'
import { z } from 'zod'
import { shareFileName, TEXT_LIMIT, type AppState, type SendResult } from '../shared/api.js'
import {
  AgentStatusSchema,
  AssetFileSchema,
  CommentKindSchema,
  FlowInputSchema,
  NewCommentSchema,
  SendModeSchema,
  StatusFilterSchema,
  type Comment,
} from '../shared/schema.js'
import { UserError } from './errors.js'
import { refuseLinks } from './files.js'
import { openInBrowser } from './open.js'
import { hasToken, isLocalRequest, proofOf } from './security.js'
import { sharePage } from './share.js'
import { Store } from './store.js'
import { Waiters } from './waiters.js'

const MAX_BODY = 256 * 1024 * 1024
const WEB_DIR = fileURLToPath(new URL('../web/', import.meta.url))

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
}

const Text = z.object({ text: z.string().trim().min(1).max(TEXT_LIMIT) })
/** Fingerprints of the comments from the repository the person saw before the click. */
const SendBody = z.object({ fromRepository: z.array(z.string()).default([]) })
const ApproveBody = z.object({ iteration: z.number().int().positive() })
const AgentName = z.string().max(100).optional()
const TakeBody = z.object({
  flowId: z.string().optional(),
  status: StatusFilterSchema.optional(),
  since: z.iso.datetime({ offset: true }).optional(),
  acknowledge: z.boolean().default(true),
})
const WaitBody = z.object({ flowId: z.string().optional(), timeoutSec: z.number().min(0).max(3600) })

export interface RunningServer {
  port: number
  store: Store
  close: () => Promise<void>
}

interface Context {
  params: string[]
  url: URL
  request: IncomingMessage
  response: ServerResponse
  body: <T extends z.ZodType>(schema: T) => Promise<z.output<T>>
}

type Route = [method: string, pattern: RegExp, handler: (context: Context) => Promise<unknown>]

/** Listens on 127.0.0.1 only. If the port is taken, the EADDRINUSE error goes to the caller. */
export async function startServer(options: { root: string; port: number; token: string }): Promise<RunningServer> {
  const { root, token } = options
  const store = new Store(root)
  const waiters = new Waiters(store)
  let port = options.port
  let lastOpened = 0
  let agentActedAt: string | undefined

  const canvasUrl = (flowId?: string) => {
    const url = new URL(`http://127.0.0.1:${port}/`)
    url.searchParams.set('token', token)
    if (flowId) url.searchParams.set('flow', flowId)
    return url.href
  }

  /** Not every request counts: hooks of any chat in the project ask for comments too, on every message. */
  const agentActed = () => {
    agentActedAt = new Date().toISOString()
    store.events.emit('change', { type: 'agent', waiting: waiters.waiting })
  }

  const routes: Route[] = [
    ['GET', /^\/api\/health$/, async () => ({ root, pid: process.pid, url: canvasUrl() })],

    // Canvas: the person
    [
      'GET',
      /^\/api\/state$/,
      async (): Promise<AppState> => ({
        project: { name: path.basename(root), root },
        config: await store.config(),
        flows: await store.listFlows(),
        agentWaiting: waiters.waiting,
        agentActedAt,
      }),
    ],
    ['GET', /^\/api\/flows\/([^/]+)\/iterations\/(\d+)$/, async ({ params }) => store.iteration(params[0]!, Number(params[1]))],
    [
      'GET',
      /^\/api\/flows\/([^/]+)\/iterations\/(\d+)\/share$/,
      async ({ params, url, response }) => {
        const [flowId, n] = [params[0]!, Number(params[1])]
        const page = await sharePage(store, flowId, n, { comments: url.searchParams.get('comments') === '1' })
        response.writeHead(200, {
          'content-type': MIME['.html'],
          'content-disposition': `attachment; filename="${shareFileName(flowId, n)}"`,
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
        })
        response.end(page)
      },
    ],
    [
      'GET',
      /^\/api\/flows\/([^/]+)\/iterations\/(\d+)\/approved$/,
      async ({ params }) => store.approved(params[0]!, Number(params[1])),
    ],
    [
      'PUT',
      /^\/api\/flows\/([^/]+)\/approvals\/([^/]+)$/,
      async ({ params, body }) => store.approve(params[0]!, params[1]!, (await body(ApproveBody)).iteration),
    ],
    ['DELETE', /^\/api\/flows\/([^/]+)\/approvals\/([^/]+)$/, async ({ params }) => store.unapprove(params[0]!, params[1]!)],
    ['GET', /^\/api\/flows\/([^/]+)\/comments$/, async ({ params }) => store.commentsForCanvas(params[0]!)],
    [
      'POST',
      /^\/api\/flows\/([^/]+)\/comments$/,
      async ({ params, body }) => store.createComment(params[0]!, await body(NewCommentSchema)),
    ],
    [
      'POST',
      /^\/api\/flows\/([^/]+)\/send$/,
      async ({ params, body }): Promise<SendResult> => ({
        sent: await store.sendAll(params[0]!, (await body(SendBody)).fromRepository),
      }),
    ],
    [
      'PATCH',
      /^\/api\/flows\/([^/]+)\/comments\/([^/]+)$/,
      async ({ params, body }) =>
        store.editDraft(params[0]!, params[1]!, await body(Text.partial().extend({ kind: CommentKindSchema.optional() }))),
    ],
    ['DELETE', /^\/api\/flows\/([^/]+)\/comments\/([^/]+)$/, async ({ params }) => store.deleteDraft(params[0]!, params[1]!)],
    [
      'POST',
      /^\/api\/flows\/([^/]+)\/comments\/([^/]+)\/reply$/,
      async ({ params, body }) => store.humanReply(params[0]!, params[1]!, (await body(Text)).text),
    ],
    [
      'DELETE',
      /^\/api\/flows\/([^/]+)\/comments\/([^/]+)\/reply$/,
      async ({ params }) => store.deleteUnsentReply(params[0]!, params[1]!),
    ],
    [
      'POST',
      /^\/api\/flows\/([^/]+)\/comments\/([^/]+)\/resolve$/,
      async ({ params }) => store.resolve(params[0]!, params[1]!),
    ],
    [
      'POST',
      /^\/api\/flows\/([^/]+)\/comments\/([^/]+)\/reopen$/,
      async ({ params }) => store.reopenByHuman(params[0]!, params[1]!),
    ],
    ['PATCH', /^\/api\/config$/, async ({ body }) => store.updateConfig(await body(z.object({ sendMode: SendModeSchema })))],
    [
      'GET',
      /^\/api\/assets\/([^/]+)$/,
      async ({ params, response }) => {
        if (!AssetFileSchema.safeParse(params[0]).success) throw new UserError('No such image', 404)
        const file = path.join(store.paths.assets, params[0]!)
        await refuseLinks(file)
        await sendFile(response, file, 'private, max-age=31536000, immutable')
      },
    ],

    // Agent: only flowpin mcp and the CLI come here
    [
      'POST',
      /^\/api\/agent\/publish$/,
      async ({ body }) => {
        const { flow, client } = await body(z.object({ flow: FlowInputSchema, client: AgentName }))
        const { openOnPublish } = await store.config()
        const result = await store.publish(flow, client)
        agentActed()
        const url = canvasUrl(flow.flowId)
        // A tab doesn't connect instantly: several publishes in a row must not open a pile of them.
        if (openOnPublish && sockets.clients.size === 0 && Date.now() - lastOpened > 30_000) {
          lastOpened = Date.now()
          openInBrowser(url)
        }
        return { ...result, url, pending: await store.pendingCount() }
      },
    ],
    [
      'POST',
      /^\/api\/agent\/comments$/,
      async ({ body }) => {
        const { acknowledge, ...filter } = await body(TakeBody)
        const feedback = await store.feedback(filter, acknowledge)
        if (acknowledge && feedback.comments.length > 0) agentActed()
        return { ...feedback, pending: await store.pendingCount() }
      },
    ],
    [
      'POST',
      /^\/api\/agent\/wait$/,
      async ({ body, response }) => {
        const { flowId, timeoutSec } = await body(WaitBody)
        const abort = new AbortController()
        let delivered: Comment[] = []
        response.on('close', () => {
          abort.abort()
          // Nobody waits for this promise, so its error is caught here: uncaught, it would stop the whole server.
          if (!response.writableFinished) store.returnToOpen(delivered).catch(console.error)
        })
        const feedback = await waiters.wait(flowId, timeoutSec * 1000, abort.signal)
        delivered = feedback.comments
        if (response.destroyed) await store.returnToOpen(delivered)
        else if (delivered.length > 0) agentActed()
        return { ...feedback, pending: await store.pendingCount() }
      },
    ],
    [
      'POST',
      /^\/api\/agent\/comments\/([^/]+)\/reply$/,
      async ({ params, body }) => {
        const { text, client } = await body(Text.extend({ client: AgentName }))
        const comment = await store.agentReply(params[0]!, text, client)
        agentActed()
        return { comment, pending: await store.pendingCount() }
      },
    ],
    [
      'POST',
      /^\/api\/agent\/comments\/([^/]+)\/resolve$/,
      async ({ params, body }) => {
        const { client, ...change } = await body(
          z.object({
            status: AgentStatusSchema,
            note: z.string().max(TEXT_LIMIT).optional(),
            fixedInIteration: z.number().int().positive().optional(),
            client: AgentName,
          }),
        )
        const comment = await store.agentResolve(params[0]!, change, client)
        agentActed()
        return { comment, pending: await store.pendingCount() }
      },
    ],
    ['GET', /^\/api\/agent\/flows$/, async () => ({ flows: await store.listFlows(), pending: await store.pendingCount() })],
  ]

  const http = createServer((request, response) => {
    handle(request, response).catch((error: unknown) => {
      if (response.headersSent) return void response.destroy()
      const status = error instanceof UserError ? error.status : 500
      if (status === 500) console.error(error)
      sendJson(response, status, { error: error instanceof Error ? error.message : String(error) })
    })
  })

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    if (!isLocalRequest(request, port)) return sendJson(response, 403, { error: 'The request didn’t come from this computer' })
    const url = requestUrl(request, port)
    if (!url) throw new UserError('Malformed address', 400)
    // Other sites can't load anything from here into their pages, the canvas's own icon included.
    response.setHeader('cross-origin-resource-policy', 'same-origin')
    if (!url.pathname.startsWith('/api/')) return serveWeb(url, response, port)
    // Asked before the token is sent: is this the project's server or another program on its port?
    if (url.pathname === '/api/proof') {
      return sendJson(response, 200, { proof: proofOf(token, port, url.searchParams.get('question') ?? '') })
    }
    if (!hasToken(request, url, token)) {
      return sendJson(response, 401, { error: 'No token. Open the canvas with the link from the agent or from flowpin serve' })
    }
    for (const [method, pattern, handler] of routes) {
      const match = request.method === method && pattern.exec(url.pathname)
      if (!match) continue
      const params = match.slice(1).map(decodeParam)
      const body = <T extends z.ZodType>(schema: T) => readBody(request, schema)
      const result = await handler({ params, url, request, response, body })
      if (!response.headersSent && !response.destroyed) sendJson(response, 200, result ?? { ok: true })
      return
    }
    throw new UserError('No such address', 404)
  }

  const sockets = new WebSocketServer({ noServer: true })
  // Any page open in the browser can reach this handler, and an error nobody catches here stops the whole server.
  http.on('upgrade', (request, socket, head) => {
    socket.on('error', () => socket.destroy())
    const url = requestUrl(request, port)
    if (!isLocalRequest(request, port) || url?.pathname !== '/ws' || !hasToken(request, url, token)) {
      socket.end('HTTP/1.1 403 Forbidden\r\n\r\n')
      return
    }
    sockets.handleUpgrade(request, socket, head, (client) => sockets.emit('connection', client, request))
  })
  // A broken frame: ws closes the connection itself, the listener only keeps the server alive.
  sockets.on('connection', (client) => client.on('error', () => undefined))
  store.events.on('change', (event) => {
    const message = JSON.stringify(event)
    for (const client of sockets.clients) if (client.readyState === client.OPEN) client.send(message)
  })

  await new Promise<void>((resolve, reject) => {
    http.once('error', reject)
    http.listen(port, '127.0.0.1', () => {
      http.off('error', reject)
      const address = http.address()
      if (address && typeof address === 'object') port = address.port
      resolve()
    })
  })

  return {
    port,
    store,
    close: () =>
      new Promise((resolve) => {
        for (const client of sockets.clients) client.terminate()
        http.close(() => resolve())
        http.closeAllConnections()
      }),
  }
}

/** undefined for addresses like "//", which URL refuses to parse. */
function requestUrl(request: IncomingMessage, port: number): URL | undefined {
  const base = `http://127.0.0.1:${port}`
  const address = request.url ?? '/'
  return URL.canParse(address, base) ? new URL(address, base) : undefined
}

function decodeParam(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    throw new UserError('Malformed address', 400)
  }
}

async function readBody<T extends z.ZodType>(request: IncomingMessage, schema: T): Promise<z.output<T>> {
  if (!request.headers['content-type']?.startsWith('application/json')) throw new UserError('Expected JSON', 415)
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length
    if (size > MAX_BODY) throw new UserError('The request is too large: pass images with image.path', 413)
    chunks.push(chunk)
  }
  let value: unknown
  try {
    value = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
  } catch {
    throw new UserError('The request body isn’t valid JSON')
  }
  const parsed = schema.safeParse(value)
  if (!parsed.success) {
    throw new UserError(parsed.error.issues.map((issue) => `${issue.path.join('.') || 'request'}: ${issue.message}`).join('; '))
  }
  return parsed.data
}

function sendJson(response: ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  response.end(JSON.stringify(value))
}

async function sendFile(response: ServerResponse, file: string, cacheControl: string): Promise<void> {
  const info = await stat(file).catch(() => undefined)
  if (!info?.isFile()) throw new UserError('File not found', 404)
  response.writeHead(200, {
    'content-type': MIME[path.extname(file)] ?? 'application/octet-stream',
    'content-length': info.size,
    'cache-control': cacheControl,
    'x-content-type-options': 'nosniff',
  })
  await pipeline(createReadStream(file), response)
}

/** The built canvas. It holds no secrets, so the token is only needed for /api and /ws. */
async function serveWeb(url: URL, response: ServerResponse, port: number): Promise<void> {
  const file = path.join(WEB_DIR, path.normalize(decodeParam(url.pathname)))
  const inside = file.startsWith(WEB_DIR) && path.extname(file) !== ''
  response.setHeader('referrer-policy', 'no-referrer')
  response.setHeader('x-frame-options', 'DENY')
  response.setHeader(
    'content-security-policy',
    [
      "default-src 'self'",
      "img-src 'self' data: blob:",
      "style-src 'self' 'unsafe-inline'",
      "font-src 'self' data:",
      `connect-src 'self' ws://127.0.0.1:${port} ws://localhost:${port}`,
      "base-uri 'none'",
      "form-action 'none'",
      "frame-ancestors 'none'",
    ].join('; '),
  )
  if (inside) return sendFile(response, file, 'public, max-age=3600')
  await sendFile(response, path.join(WEB_DIR, 'index.html'), 'no-store')
}
