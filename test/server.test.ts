import { once } from 'node:events'
import { readFile, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { createServer, request } from 'node:http'
import { connect, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it, onTestFinished } from 'vitest'
import { WebSocket } from 'ws'
import { AgentClient } from '../src/server/client.js'
import { writeJsonAtomic } from '../src/server/files.js'
import { findServer, serveProject } from '../src/server/instance.js'
import { projectPaths } from '../src/server/project.js'
import { projectToken, proofOf } from '../src/server/security.js'
import { TOKEN_HEADER } from '../src/shared/api.js'
import type { ServerEvent } from '../src/shared/api.js'
import { pin, sampleFlow, tempProject, arrive, serve } from './helpers.js'

async function running() {
  const root = await tempProject()
  const { address, server } = await serve(root)
  onTestFinished(() => server!.close())
  const call = async (method: string, path: string, body?: unknown, signal?: AbortSignal) => {
    const response = await fetch(`${address.baseUrl}/api/${path}`, {
      method,
      headers: { [TOKEN_HEADER]: address.token, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    })
    return { status: response.status, body: (await response.json()) as any }
  }
  return { root, address, store: server!.store, call }
}

/** fetch doesn't allow overriding Host, so the request is built by hand. */
function raw(port: number, headers: Record<string, string>, path = '/api/state'): Promise<number> {
  return new Promise((resolve, reject) => {
    request({ host: '127.0.0.1', port, path, headers }, (response) => {
      response.resume()
      resolve(response.statusCode!)
    })
      .on('error', reject)
      .end()
  })
}

/** A WebSocket handshake over a bare socket: the ws client won't send a malformed address or a broken frame. */
async function upgrade(port: number, path: string, headers: Record<string, string>) {
  const socket = connect(port, '127.0.0.1')
  onTestFinished(() => void socket.destroy())
  const lines = Object.entries({
    ...headers,
    connection: 'Upgrade',
    upgrade: 'websocket',
    'sec-websocket-version': '13',
    'sec-websocket-key': Buffer.alloc(16).toString('base64'),
  }).map(([name, value]) => `${name}: ${value}`)
  socket.write([`GET ${path} HTTP/1.1`, ...lines, '', ''].join('\r\n'))
  const [answer] = (await once(socket, 'data')) as [Buffer]
  return { socket, answer: answer.toString() }
}

describe('access', () => {
  it('requires the token, its own Host and its own Origin', async () => {
    const { address } = await running()
    const port = Number(new URL(address.baseUrl).port)
    const host = `127.0.0.1:${port}`
    const token = { [TOKEN_HEADER]: address.token }
    expect(await raw(port, { host, ...token })).toBe(200)
    expect(await raw(port, { host, origin: `http://${host}`, ...token })).toBe(200)
    expect(await raw(port, { host })).toBe(401)
    expect(await raw(port, { host, [TOKEN_HEADER]: 'wrong' })).toBe(401)
    expect(await raw(port, { host: `evil.example:${port}`, ...token })).toBe(403)
    expect(await raw(port, { host, origin: 'http://evil.example', ...token })).toBe(403)
  })

  it("WebSocket doesn't open without a token", async () => {
    const { address } = await running()
    const socket = new WebSocket(`${address.baseUrl.replace('http', 'ws')}/ws`)
    await expect(
      new Promise((resolve, reject) => {
        socket.on('open', resolve)
        socket.on('error', reject)
      }),
    ).rejects.toThrow(/403/)
  })

  it("an image name can't escape the folder", async () => {
    const { call } = await running()
    expect((await call('GET', `assets/${encodeURIComponent('../config.json')}`)).status).toBe(404)
    expect((await call('GET', `flows/${encodeURIComponent('../..')}/comments`)).status).toBe(400)
  })
})

describe('malformed requests', () => {
  it('a WebSocket request for "//" gets 403 and the server keeps running', async () => {
    const { address } = await running()
    const port = Number(new URL(address.baseUrl).port)
    const host = `127.0.0.1:${port}`
    const token = { [TOKEN_HEADER]: address.token }
    // Any site open in the browser can send this: the address used to crash the server before Host was checked.
    const foreign = await upgrade(port, '//', { host: `evil.example:${port}`, origin: 'http://evil.example' })
    expect(foreign.answer).toMatch(/^HTTP\/1\.1 403 /)
    const own = await upgrade(port, '//', { host, ...token })
    expect(own.answer).toMatch(/^HTTP\/1\.1 403 /)
    expect(await raw(port, { host, ...token })).toBe(200)
  })

  it('a plain request for "//" gets 400', async () => {
    const { address } = await running()
    const port = Number(new URL(address.baseUrl).port)
    const host = `127.0.0.1:${port}`
    expect(await raw(port, { host }, '//')).toBe(400)
    expect(await raw(port, { host, [TOKEN_HEADER]: address.token })).toBe(200)
  })

  it("a broken frame from a connected client doesn't crash the server", async () => {
    const { address, call } = await running()
    const port = Number(new URL(address.baseUrl).port)
    const { socket, answer } = await upgrade(port, `/ws?token=${address.token}`, { host: `127.0.0.1:${port}` })
    expect(answer).toMatch(/^HTTP\/1\.1 101 /)
    const reply = once(socket, 'data') as Promise<[Buffer]>
    socket.write(Buffer.from([0xff, 0xff, 0xff]))
    // A close frame back: the server has read the bytes and rejected them.
    expect((await reply)[0][0]).toBe(0x88)
    socket.destroy()
    expect((await call('GET', 'state')).status).toBe(200)
  })
})

describe('project server', () => {
  it('one per project: a second run finds the first', async () => {
    const { root, address } = await running()
    expect((await findServer(root))?.baseUrl).toBe(address.baseUrl)
    const second = await serveProject(root, 4848)
    expect(second.server).toBeUndefined()
    expect(second.address.baseUrl).toBe(address.baseUrl)
  })

  it('port taken by another project: takes the next one', async () => {
    const { address } = await running()
    const port = Number(new URL(address.baseUrl).port)
    const other = await serveProject(await tempProject(), port)
    onTestFinished(() => other.server!.close())
    expect(Number(new URL(other.address.baseUrl).port)).toBeGreaterThan(port)
  })
})

describe('publishing and waiting', () => {
  it('publish notifies the canvas over WebSocket', async () => {
    const { root, address, call } = await running()
    const socket = new WebSocket(`${address.baseUrl.replace('http', 'ws')}/ws?token=${address.token}`)
    onTestFinished(() => socket.terminate())
    await new Promise((resolve) => socket.once('open', resolve))
    const event = new Promise<ServerEvent>((resolve) => socket.once('message', (data) => resolve(JSON.parse(String(data)))))
    const result = await call('POST', 'agent/publish', { flow: await sampleFlow(root), client: 'Claude Code' })
    expect(result.body).toMatchObject({ flowId: 'onboarding', iteration: 1, pending: 0 })
    expect(result.body.url).toContain('flow=onboarding')
    expect(await event).toEqual({ type: 'flow', flowId: 'onboarding', iteration: 1 })
  })

  it('wait returns the batch right after the button', async () => {
    const { root, store, call } = await running()
    await store.publish(await sampleFlow(root))
    const waiting = call('POST', 'agent/wait', { timeoutSec: 15 })
    await expect.poll(async () => (await call('GET', 'state')).body.agentWaiting).toBe(true)
    for (const nodeId of ['welcome', 'signup', 'net-error']) await call('POST', 'flows/onboarding/comments', pin(nodeId))
    expect((await call('POST', 'flows/onboarding/send')).body.sent).toHaveLength(3)
    const { body } = await waiting
    expect(body.comments.map((comment: { id: string }) => comment.id)).toEqual(['c_1', 'c_2', 'c_3'])
    expect(body.pending).toBe(0)
  })

  it('the canvas knows when an agent last did something, and a hook asking for comments isn’t that', async () => {
    const { root, store, call } = await running()
    const actedAt = async () => (await call('GET', 'state')).body.agentActedAt as string | undefined
    await store.publish(await sampleFlow(root))
    await store.createComment('onboarding', pin())
    await call('POST', 'agent/comments')
    await call('GET', 'agent/flows')
    await store.sendAll('onboarding')
    await call('POST', 'agent/comments', { acknowledge: false })
    expect(await actedAt()).toBeUndefined()

    const events: ServerEvent[] = []
    store.events.on('change', (event) => events.push(event))
    await call('POST', 'agent/comments')
    const taken = await actedAt()
    expect(taken).toBeDefined()
    // Taken again, nothing changes in the comments, but the canvas has to hear that the agent is back.
    events.length = 0
    await call('POST', 'agent/comments', { status: 'acknowledged' })
    expect(events).toEqual([{ type: 'agent', waiting: false }])
    expect(Date.parse((await actedAt())!)).toBeGreaterThanOrEqual(Date.parse(taken!))
  })

  it('wait returns an empty list on timeout', async () => {
    const { call } = await running()
    expect((await call('POST', 'agent/wait', { timeoutSec: 0.2 })).body).toEqual({ comments: [], approved: {}, pending: 0 })
  })

  it("an aborted wait doesn't take the comments", async () => {
    const { root, store, call } = await running()
    await store.publish(await sampleFlow(root))
    const abort = new AbortController()
    const waiting = call('POST', 'agent/wait', { timeoutSec: 15 }, abort.signal)
    await expect.poll(async () => (await call('GET', 'state')).body.agentWaiting).toBe(true)
    abort.abort()
    await expect(waiting).rejects.toThrow()
    await store.createComment('onboarding', pin())
    await store.sendAll('onboarding')
    await expect.poll(() => store.pendingCount()).toBe(1)
  })
})

describe('a corrupted file', () => {
  it("fails the agent's call with its name, and the comments wait for the next one", async () => {
    const { root, store, call } = await running()
    await store.publish(await sampleFlow(root))
    await store.createComment('onboarding', pin())
    await store.sendAll('onboarding')
    await writeFile(store.paths.approvals('onboarding'), '<<<<<<< HEAD')
    for (const path of ['agent/comments', 'agent/wait']) {
      const { status, body } = await call('POST', path, path === 'agent/wait' ? { timeoutSec: 5 } : {})
      expect(status).toBe(500)
      expect(body.error).toMatch(/approvals\.json.*git conflict/)
    }
    await rm(store.paths.approvals('onboarding'))
    expect((await call('POST', 'agent/wait', { timeoutSec: 5 })).body).toMatchObject({ comments: [{ id: 'c_1' }], pending: 0 })
  })
})

describe('"Looks good"', () => {
  it('is set and taken back over HTTP, and the canvas hears about both', async () => {
    const { root, address, store, call } = await running()
    await store.publish(await sampleFlow(root))
    const events: ServerEvent[] = []
    const socket = new WebSocket(`${address.baseUrl.replace('http', 'ws')}/ws?token=${address.token}`)
    onTestFinished(() => socket.terminate())
    socket.on('message', (data) => events.push(JSON.parse(String(data))))
    await once(socket, 'open')
    const approved = async () => (await call('GET', 'flows/onboarding/iterations/1/approved')).body

    expect((await call('PUT', 'flows/onboarding/approvals/welcome', { iteration: 1 })).status).toBe(200)
    expect(await approved()).toEqual(['welcome'])
    expect((await call('DELETE', 'flows/onboarding/approvals/welcome')).status).toBe(200)
    expect(await approved()).toEqual([])
    const event = { type: 'approvals', flowId: 'onboarding' }
    await expect.poll(() => events).toEqual([event, event])

    expect((await call('PUT', 'flows/onboarding/approvals/has-account', { iteration: 1 })).status).toBe(400)
    expect((await call('PUT', 'flows/onboarding/approvals/nowhere', { iteration: 1 })).status).toBe(404)
  })

  it('needs the token', async () => {
    const { root, address, store } = await running()
    await store.publish(await sampleFlow(root))
    await store.approve('onboarding', 'signup', 1)
    const bare = async (method: string, path: string) =>
      (await fetch(`${address.baseUrl}/api/flows/onboarding/${path}`, { method })).status
    expect(await bare('PUT', 'approvals/welcome')).toBe(401)
    expect(await bare('DELETE', 'approvals/signup')).toBe(401)
    expect(await bare('GET', 'iterations/1/approved')).toBe(401)
    expect(await store.approved('onboarding', 1)).toEqual(['signup'])
  })
})

/** Another program on a port: it remembers everything it was sent and agrees with every question. */
async function foreignServer(root: string, port = 0) {
  const seen: string[] = []
  const server = createServer((request, response) => {
    seen.push(`${request.url} ${JSON.stringify(request.headers)}`)
    const answer = { proof: '0'.repeat(64), root, pid: 1, url: 'http://127.0.0.1/' }
    response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(answer))
  })
  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve))
  onTestFinished(() => void server.close())
  return { port: (server.address() as AddressInfo).port, seen }
}

describe('server identity', () => {
  it('keeps the token outside the project, in a folder closed to others', async () => {
    const paths = projectPaths(await tempProject())
    await projectToken(paths)
    expect(paths.state.startsWith(path.join(tmpdir(), 'flowpin-state-'))).toBe(true)
    expect(path.relative(paths.root, paths.serverLog).startsWith('..')).toBe(true)
    if (process.platform === 'win32') return
    expect((await stat(paths.state)).mode & 0o777).toBe(0o700)
    expect((await stat(paths.token)).mode & 0o777).toBe(0o600)
  })

  it("a foreign server on the project's port never receives the token", async () => {
    const root = await tempProject()
    const paths = projectPaths(root)
    const foreign = await foreignServer(root)
    const { address, server } = await serveProject(root, foreign.port)
    onTestFinished(() => server!.close())
    expect(Number(new URL(address.baseUrl).port)).toBeGreaterThan(foreign.port)

    // server.json left from before a restart names a port that another program holds now.
    await writeJsonAtomic(paths.serverInfo, { port: foreign.port, pid: 1 })
    expect(await findServer(root)).toBeUndefined()

    const token = (await readFile(paths.token, 'utf8')).trim()
    expect(foreign.seen.length).toBeGreaterThanOrEqual(2)
    expect(foreign.seen.join('\n')).not.toContain(token)
    expect(foreign.seen.join('\n')).not.toContain(TOKEN_HEADER)
  })

  it('proves it knows the token without showing it, for its own port only', async () => {
    const { address } = await running()
    const port = Number(new URL(address.baseUrl).port)
    const response = await fetch(`${address.baseUrl}/api/proof?question=q1`)
    const text = await response.text()
    expect(response.status).toBe(200)
    expect(text).not.toContain(address.token)
    expect(JSON.parse(text)).toEqual({ proof: proofOf(address.token, port, 'q1') })
    expect(proofOf(address.token, port + 1, 'q1')).not.toBe(proofOf(address.token, port, 'q1'))
  })

  it("the agent's client finds its server again after another project's server took the port", async () => {
    const root = await tempProject()
    const first = await serve(root)
    const port = first.server!.port
    const client = new AgentClient(root)
    expect((await client.flows()).flows).toEqual([])
    await first.server!.close()

    const other = await serveProject(await tempProject(), port)
    onTestFinished(() => other.server!.close())
    expect(other.server!.port).toBe(port)
    const again = await serveProject(root, port)
    onTestFinished(() => again.server!.close())
    await again.server!.store.publish(await sampleFlow(root))

    expect((await client.flows()).flows.map((flow) => flow.flowId)).toEqual(['onboarding'])
  })

  it("the agent's client doesn't send the token to a program that took its server's port", async () => {
    const root = await tempProject()
    const first = await serve(root)
    const client = new AgentClient(root)
    await client.flows()
    await first.server!.close()

    const foreign = await foreignServer(root, first.server!.port)
    const again = await serveProject(root, foreign.port)
    onTestFinished(() => again.server!.close())
    expect((await client.flows()).flows).toEqual([])
    expect(foreign.seen.join('\n')).not.toContain(first.address.token)
  })
})

describe("the person's routes", () => {
  it('edit, reply, resolve, reopen and delete the comment of the named flow', async () => {
    const { root, store, call } = await running()
    await store.publish(await sampleFlow(root))
    await store.createComment('onboarding', pin())
    const one = 'flows/onboarding/comments/c_1'
    expect((await call('PATCH', 'flows/other/comments/c_1', { text: 'x' })).status).toBe(404)
    expect((await call('PATCH', one, { text: 'Edited' })).body.thread[0].text).toBe('Edited')
    await call('POST', 'flows/onboarding/send')
    expect((await call('POST', `${one}/reply`, { text: 'More' })).body.thread).toHaveLength(2)
    expect((await call('DELETE', `${one}/reply`)).body.thread).toHaveLength(1)
    expect((await call('POST', `${one}/resolve`)).body.status).toBe('resolved')
    expect((await call('POST', `${one}/reopen`)).body.status).toBe('open')
    await store.createComment('onboarding', pin())
    expect((await call('DELETE', 'flows/onboarding/comments/c_2')).status).toBe(200)
    expect(await store.comments('onboarding')).toHaveLength(1)
  })
})

describe('comments that came with the repository', () => {
  it('are marked for the canvas and go only when the button names them, once', async () => {
    const { root, store, call } = await running()
    await store.publish(await sampleFlow(root))
    await arrive(store)
    // Not on any screen, so the canvas never names it.
    await arrive(store, { id: 'c_2', iteration: 999 })
    const canvas = async () => (await call('GET', 'flows/onboarding/comments')).body
    const taken = async () => (await call('POST', 'agent/comments', {})).body

    const marks = (await canvas()).map((comment: { fromRepository?: string }) => comment.fromRepository)
    const print = expect.stringMatching(/^[0-9a-f]{64}$/)
    expect(marks).toEqual([print, print])
    expect((await call('GET', 'state')).body.flows[0].openComments).toBe(0)
    expect(await taken()).toMatchObject({ comments: [], held: 1, pending: 0 })

    expect((await call('POST', 'flows/onboarding/send')).body.sent).toEqual([])
    expect((await taken()).comments).toEqual([])

    const sent = (await call('POST', 'flows/onboarding/send', { fromRepository: [marks[0]] })).body.sent
    expect(sent.map((comment: { id: string }) => comment.id)).toEqual(['c_1'])
    expect((await canvas())[0].fromRepository).toBeUndefined()
    expect((await taken()).comments).toMatchObject([{ id: 'c_1', status: 'acknowledged' }])
    expect((await taken()).comments).toEqual([])
  })
})

it.skipIf(process.platform === 'win32')("an image that is a link isn't served", async () => {
  const { root, store, call } = await running()
  await store.publish(await sampleFlow(root))
  const file = (await store.iteration('onboarding', 1)).nodes[0]!.asset!.file
  const secret = path.join(await tempProject(), 'private.txt')
  await writeFile(secret, 'private words')
  await rm(path.join(store.paths.assets, file))
  await symlink(secret, path.join(store.paths.assets, file))
  const answer = await call('GET', `assets/${file}`)
  expect(answer.status).toBe(400)
  expect(answer.body.error).toMatch(/is a link/)
})
