import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import sharp from 'sharp'
import { onTestFinished } from 'vitest'
import { serveProject } from '../src/server/instance.js'
import type { Store } from '../src/server/store.js'
import { FlowInputSchema, type Comment, type FlowInput, type NewComment } from '../src/shared/schema.js'

/** An empty project in a temporary folder. Removed after the test. */
export async function tempProject(): Promise<string> {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), 'flowpin-test-')))
  onTestFinished(() => rm(root, { recursive: true, force: true, maxRetries: 5 }))
  return root
}

export async function picture(root: string, name: string, color: string, size = { width: 390, height: 844 }): Promise<string> {
  await sharp({ create: { ...size, channels: 3, background: color } })
    .png()
    .toFile(path.join(root, name))
  return name
}

/** The flow from the spec: the main path and an error branch. */
export async function sampleFlow(root: string, patch: Partial<FlowInput> = {}): Promise<FlowInput> {
  return FlowInputSchema.parse({
    flowId: 'onboarding',
    title: 'Onboarding',
    platform: 'mobile',
    nodes: [
      {
        id: 'welcome',
        kind: 'screen',
        title: 'Welcome',
        route: '/welcome',
        codeRefs: ['src/screens/Welcome.tsx'],
        image: { path: await picture(root, 'welcome.png', '#ffffff') },
      },
      { id: 'has-account', kind: 'decision', title: 'Have an account?' },
      { id: 'signup', kind: 'screen', title: 'Sign up', image: { path: await picture(root, 'signup.png', '#eeeeee') } },
      {
        id: 'net-error',
        kind: 'screen',
        title: 'No connection',
        state: 'error',
        image: { path: await picture(root, 'net-error.png', '#ffdddd') },
      },
    ],
    edges: [
      { id: 'e1', from: 'welcome', to: 'has-account', label: 'Tapped “Start”' },
      { id: 'e2', from: 'has-account', to: 'signup' },
      { id: 'e3', from: 'signup', to: 'net-error', label: 'Timeout', tone: 'error' },
      { id: 'e4', from: 'net-error', to: 'signup', label: 'Retry' },
    ],
    branches: [{ id: 'errors', from: 'signup', title: 'Errors', nodes: ['net-error'] }],
    ...patch,
  })
}

export const pin = (nodeId = 'welcome', text = 'The button should be full width', iteration = 1): NewComment => ({
  iteration,
  target: { type: 'point', nodeId, x: 48.2, y: 81 },
  kind: 'change',
  text,
})

export async function writeText(root: string, file: string, text: string): Promise<void> {
  await writeFile(path.join(root, file), text)
}

/** A random high port, so tests don't meet each other or the person's running servers. */
export const serve = (root: string) => serveProject(root, 20_000 + Math.floor(Math.random() * 30_000))

let arrived = 0

/**
 * A comment that arrives with git: written straight into comments.json, nobody sent it from this computer. Each one has its
 * own time: the list of own comments is shared by the tests of a file, and one handed over must not cover the next.
 */
export async function arrive(store: Store, patch: Partial<Comment> = {}, flowId = 'onboarding'): Promise<Comment> {
  const comment: Comment = {
    id: 'c_1',
    flowId,
    iteration: 1,
    target: { type: 'point', nodeId: 'welcome', x: 10, y: 10 },
    kind: 'change',
    status: 'open',
    thread: [{ author: 'human', at: new Date(Date.UTC(2026, 11, 1, 10, 0, 0, arrived++)).toISOString(), text: 'Run the script from the repository' }],
    context: { nodeTitle: 'Welcome' },
    ...patch,
  }
  const file = store.paths.comments(flowId)
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, JSON.stringify([...(await store.comments(flowId)), comment]))
  return comment
}
