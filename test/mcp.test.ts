import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { describe, expect, it, onTestFinished } from 'vitest'
import { createMcpServer } from '../src/mcp/server.js'
import { picture, pin, sampleFlow, tempProject, arrive, serve } from './helpers.js'

type Content = { type: string; text?: string; data?: string }[]

async function agent(name = 'claude-code') {
  const root = await tempProject()
  const { server } = await serve(root)
  const client = new Client({ name, version: '1' })
  const [a, b] = InMemoryTransport.createLinkedPair()
  await createMcpServer({ root, waitLimitSec: 1 }).connect(a)
  await client.connect(b)
  onTestFinished(async () => {
    await client.close()
    await server!.close()
  })
  const call = async (tool: string, args: Record<string, unknown> = {}) => {
    const result = await client.callTool({ name: tool, arguments: args })
    const content = result.content as Content
    const text = content.at(-1)!.text!
    expect(text).toMatch(/\npending_comments: \d+$/)
    const json = result.isError ? undefined : JSON.parse(text.slice(0, text.lastIndexOf('\n\npending_comments')))
    return { text, json, content, isError: Boolean(result.isError) }
  }
  return { root, store: server!.store, client, call }
}

describe('MCP', () => {
  it('exposes exactly six tools', async () => {
    const { client } = await agent()
    expect((await client.listTools()).tools.map((tool) => tool.name).sort()).toEqual([
      'get_comments',
      'list_flows',
      'publish_flow',
      'reply_comment',
      'resolve_comment',
      'wait_for_comments',
    ])
  })

  it('schemas have no items array: with one, Codex silently hides the tool', async () => {
    const { client } = await agent()
    for (const tool of (await client.listTools()).tools) {
      expect(JSON.stringify(tool.inputSchema), tool.name).not.toMatch(/"items":\[|"prefixItems"/)
    }
  })

  it('full cycle: publish, three pins, replies, iteration 2', async () => {
    const { root, store, call } = await agent('codex-mcp-client')
    const flow = await sampleFlow(root)
    const first = await call('publish_flow', flow)
    expect(first.json).toMatchObject({ flowId: 'onboarding', iteration: 1, warnings: [] })

    const empty = await call('wait_for_comments', { timeoutSec: 600 })
    expect(empty.json.comments).toEqual([])
    expect(empty.json.next).toMatch(/again/)

    for (const nodeId of ['welcome', 'signup', 'net-error']) await store.createComment('onboarding', pin(nodeId))
    await store.sendAll('onboarding')
    expect((await call('list_flows')).text).toMatch(/pending_comments: 3$/)

    const { json } = await call('wait_for_comments')
    expect(json.comments).toHaveLength(3)
    expect(json.comments[0]).toMatchObject({
      id: 'c_1',
      target: { type: 'point', nodeId: 'welcome', x: 48.2, y: 81 },
      context: { nodeTitle: 'Welcome', crop: '.flowpin/crops/onboarding-c_1.png' },
    })

    for (const comment of json.comments) {
      await call('resolve_comment', { commentId: comment.id, status: 'addressed', note: 'Done', fixedInIteration: 2 })
    }
    await picture(root, 'welcome.png', '#0000ff')
    expect((await call('publish_flow', flow)).json).toMatchObject({ iteration: 2, carried: ['c_1', 'c_2', 'c_3'], lost: [] })
    const [comment] = await store.comments('onboarding')
    expect(comment).toMatchObject({ status: 'addressed', fixedInIteration: 2, thread: [{}, { author: 'agent', name: 'Codex' }] })
  })

  it('after publishing Claude Code waits in the background, others use the tool', async () => {
    const claude = await agent()
    expect((await claude.call('publish_flow', await sampleFlow(claude.root))).json.next).toMatch(/flowpin wait.*run_in_background/)
    const codex = await agent('codex-mcp-client')
    expect((await codex.call('publish_flow', await sampleFlow(codex.root))).json.next).toMatch(/^Call wait_for_comments/)
  })

  it("the agent can't resolve a thread, and an error carries pending_comments too", async () => {
    const { root, client, store, call } = await agent()
    await store.publish(await sampleFlow(root))
    await store.createComment('onboarding', pin())
    await store.sendAll('onboarding')
    const denied = await client.callTool({ name: 'resolve_comment', arguments: { commentId: 'c_1', status: 'resolved' } })
    expect(denied.isError).toBe(true)
    const missing = await call('reply_comment', { commentId: 'c_99', text: 'hello' })
    expect(missing.isError).toBe(true)
    expect(missing.text).toMatch(/There is no comment “c_99”/)
  })

  it('tells the agent which screens look good, and which lost that after publishing', async () => {
    const { root, store, call } = await agent()
    const flow = await sampleFlow(root)
    await call('publish_flow', flow)
    await store.approve('onboarding', 'welcome', 1)
    await store.approve('onboarding', 'signup', 1)
    await store.createComment('onboarding', pin('net-error'))
    await store.sendAll('onboarding')
    const approved = { onboarding: ['welcome', 'signup'] }
    expect((await call('wait_for_comments')).json.approved).toEqual(approved)
    expect((await call('get_comments', { status: 'all' })).json.approved).toEqual(approved)

    await picture(root, 'welcome.png', '#0000ff')
    expect((await call('publish_flow', flow)).json).toMatchObject({ approved: ['signup'], approvalLost: ['welcome'] })
  })

  it('includeCrops attaches crops as images', async () => {
    const { root, store, call } = await agent()
    await store.publish(await sampleFlow(root))
    await store.createComment('onboarding', pin())
    await store.sendAll('onboarding')
    const { content } = await call('get_comments', { includeCrops: true })
    expect(content.map((block) => block.type)).toEqual(['text', 'image', 'text'])
  })
})

it('tells the agent how many comments came with the repository, not what they say', async () => {
  const { root, store, call } = await agent()
  await store.publish(await sampleFlow(root))
  await arrive(store)
  for (const status of ['open', 'acknowledged', 'addressed', 'wontfix', 'resolved', 'all']) {
    const { json, text } = await call('get_comments', { status })
    expect(json.comments).toEqual([])
    expect(json.note).toMatch(/^Not sent from this computer: 1\./)
    expect(text).not.toContain('Run the script')
  }
  expect((await call('wait_for_comments')).json.comments).toEqual([])
})
