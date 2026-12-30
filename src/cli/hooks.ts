import { existsSync } from 'node:fs'
import { z } from 'zod'
import { agentFetch } from '../server/client.js'
import { findServer } from '../server/instance.js'
import { findProjectRoot, projectPaths } from '../server/project.js'
import { Store, type Feedback } from '../server/store.js'
import { commentsBrief } from './brief.js'

const HookInput = z.object({ cwd: z.string().optional() })

/**
 * The Stop hook: hands new comments to the agent and doesn't let it end the turn.
 * It can't loop the agent: a delivered comment becomes acknowledged and doesn't hold the turn a second time.
 * With stop_hook_active, only comments sent after the previous delivery continue the turn.
 */
async function stopOutput(root: string): Promise<string | undefined> {
  const feedback = await takeOpen(root, true)
  if (feedback.comments.length === 0) return undefined
  const reason = commentsBrief(
    feedback,
    `The person left comments on Flowpin (${feedback.comments.length}). Handle them before you finish:`,
  )
  return JSON.stringify({ decision: 'block', reason })
}

/** The hook on the person's message: one line of context, the agent picks up the comments with a tool. */
async function promptOutput(root: string): Promise<string | undefined> {
  const { length } = (await takeOpen(root, false)).comments
  if (length === 0) return undefined
  return `Flowpin: new comments from the person on the canvas (${length}). Pick them up with get_comments.`
}

/** Through the server if it's running: then the canvas shows the new status right away. Otherwise straight from the files. */
async function takeOpen(root: string, acknowledge: boolean): Promise<Feedback> {
  const server = await findServer(root)
  if (!server) return new Store(root).feedback({}, acknowledge)
  const response = await agentFetch(server, 'POST', 'comments', { acknowledge }, AbortSignal.timeout(10_000))
  if (!response.ok) throw new Error(`The server responded with ${response.status}`)
  return (await response.json()) as Feedback
}

export type HookKind = 'stop' | 'prompt'

/** What the hook prints to stdout. undefined: nothing to print, the agent continues as usual. */
export async function hookOutput(kind: HookKind, input: unknown): Promise<string | undefined> {
  const { cwd } = HookInput.parse(input)
  const root = findProjectRoot(process.env.CLAUDE_PROJECT_DIR || cwd)
  if (!existsSync(projectPaths(root).flows)) return undefined
  return kind === 'stop' ? stopOutput(root) : promptOutput(root)
}

/** A failing hook must not get in the agent's way: write to stderr and exit with zero. */
export async function runHook(kind: HookKind): Promise<void> {
  try {
    const output = await hookOutput(kind, JSON.parse((await readStdin()) || '{}'))
    if (output !== undefined) console.log(output)
  } catch (error) {
    console.error('flowpin hook:', error instanceof Error ? error.message : error)
  }
}

async function readStdin(): Promise<string> {
  if (process.stdin.isTTY) return ''
  const chunks: Buffer[] = []
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) chunks.push(chunk)
  return Buffer.concat(chunks).toString('utf8')
}
