import { describe, expect, it, onTestFinished } from 'vitest'
import { waitForComments, waitReport } from '../src/cli/wait.js'
import { TOKEN_HEADER } from '../src/shared/api.js'
import { pin, sampleFlow, tempProject, arrive, serve } from './helpers.js'

async function project() {
  const root = await tempProject()
  const { address, server } = await serve(root)
  let closed = false
  const close = async () => {
    if (!closed) await server!.close()
    closed = true
  }
  onTestFinished(close)
  const store = server!.store
  await store.publish(await sampleFlow(root))
  const waiting = async () => {
    const response = await fetch(`${address.baseUrl}/api/state`, { headers: { [TOKEN_HEADER]: address.token } })
    return ((await response.json()) as { agentWaiting: boolean }).agentWaiting
  }
  const send = async () => {
    await store.createComment('onboarding', pin())
    await store.sendAll('onboarding')
  }
  return { root, store, close, waiting, send }
}

describe('flowpin wait', () => {
  it('waits for the "Send to agent" button and ends with the comments and instructions', async () => {
    const { root, store, waiting, send } = await project()
    const result = waitForComments(root)
    await expect.poll(waiting).toBe(true)
    await send()
    expect(await result).toMatchObject({ reason: 'comments', comments: [{ id: 'c_1' }] })
    expect(await store.pendingCount()).toBe(0)

    const report = waitReport(await result)
    expect(report).toContain('The button should be full width')
    expect(report).toMatch(/resolve_comment[\s\S]*run flowpin wait in the background again/)
  })

  it('names the approved screens only of the flows the comments are from', async () => {
    const { store, send } = await project()
    await send()
    const comments = await store.takeForAgent()
    const report = (approved: Record<string, string[]>) => waitReport({ reason: 'comments', comments, approved })
    const text = report({ onboarding: ['signup', 'net-error'], checkout: ['cart'] })
    expect(text).toMatch(/“Looks good”.*: onboarding \(signup, net-error\);$/m)
    expect(text).not.toContain('checkout')
    expect(report({ checkout: ['cart'] })).not.toContain('Looks good')
  })

  it('returns at once what was sent before it started', async () => {
    const { root, send } = await project()
    await send()
    expect(await waitForComments(root)).toMatchObject({ reason: 'comments' })
  })

  it('when time runs out, says what to do next', async () => {
    const { root } = await project()
    expect(await waitForComments(root, { minutes: 0.005 })).toEqual({ reason: 'empty' })
    expect(waitReport({ reason: 'empty' })).toMatch(/once more/)
  })

  it('a newer run replaces the previous one and gets the comments', async () => {
    const { root, waiting, send } = await project()
    const first = waitForComments(root)
    await expect.poll(waiting).toBe(true)
    const second = waitForComments(root)
    expect(await first).toEqual({ reason: 'replaced' })
    await send()
    expect(await second).toMatchObject({ reason: 'comments' })
  })

  it("ends when the server is stopped and doesn't start it itself", async () => {
    const { root, waiting, close } = await project()
    const result = waitForComments(root)
    await expect.poll(waiting).toBe(true)
    await close()
    expect(await result).toEqual({ reason: 'stopped' })
  })
})

it("doesn't wake up for a comment that came with the repository", async () => {
  const { root, store } = await project()
  await arrive(store)
  expect(await store.pendingCount()).toBe(0)
  expect(await waitForComments(root, { minutes: 0.005 })).toEqual({ reason: 'empty' })
})
