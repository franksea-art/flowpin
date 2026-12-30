import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { AgentClient, MAX_CALL_SEC } from '../server/client.js'
import { UserError } from '../server/errors.js'
import { writeFileAtomic } from '../server/files.js'
import { ensureServer, findServer } from '../server/instance.js'
import { projectPaths } from '../server/project.js'
import type { Feedback } from '../server/store.js'
import { commentsBrief } from './brief.js'

/** Claude Code keeps a background command for at most two hours. We finish a little earlier to say what to do next. */
export const DEFAULT_WAIT_MIN = 115
const CHECK_MS = 1_000

export type WaitResult =
  | ({ reason: 'comments' } & Feedback)
  /** empty: time ran out; replaced: a newer run is waiting; stopped: nobody or nothing left to wait for. */
  | { reason: 'empty' | 'replaced' | 'stopped' }

/**
 * Waits until the person clicks "Send to agent". The agent runs this as a background command and ends its turn:
 * when the command finishes, the client wakes the agent up, and the person doesn't have to write in the chat.
 */
export async function waitForComments(
  root: string,
  { minutes = DEFAULT_WAIT_MIN }: { minutes?: number } = {},
): Promise<WaitResult> {
  await ensureServer(root)
  const ticket = projectPaths(root).waitTicket
  const id = randomUUID()
  await writeFileAtomic(ticket, id)

  const parent = process.ppid
  const abort = new AbortController()
  let ended: 'replaced' | 'stopped' = 'stopped'
  const check = setInterval(async () => {
    // Two waiting runs would take comments at random. The latest one stays: the previous one may belong to a closed chat.
    if ((await readFile(ticket, 'utf8').catch(() => id)) !== id) ended = 'replaced'
    // The agent closed but the command kept running: the comments would go nowhere.
    else if (process.ppid === parent) return
    abort.abort()
  }, CHECK_MS)

  const client = new AgentClient(root)
  const deadline = Date.now() + minutes * 60_000
  try {
    while (!abort.signal.aborted) {
      const left = (deadline - Date.now()) / 1_000
      if (left <= 0) return { reason: 'empty' }
      try {
        const { comments, approved } = await client.wait(undefined, Math.min(left, MAX_CALL_SEC), abort.signal)
        if (comments.length > 0) return { reason: 'comments', comments, approved }
      } catch (error) {
        if (abort.signal.aborted) break
        if (error instanceof UserError) throw error
        // The connection dropped. The server was stopped on purpose, so we don't start it ourselves.
        if (!(await findServer(root))) return { reason: 'stopped' }
        await delay(CHECK_MS)
      }
    }
    return { reason: ended }
  } finally {
    clearInterval(check)
  }
}

export function waitReport(result: WaitResult, minutes = DEFAULT_WAIT_MIN): string {
  switch (result.reason) {
    case 'comments':
      return commentsBrief(
        result,
        `The person clicked “Send to agent” on Flowpin (comments: ${result.comments.length}). Handle them:`,
        ['- when you’re done, run flowpin wait in the background again and end your turn.'],
      )
    case 'empty':
      return (
        `No comments in ${minutes} min. Run flowpin wait in the background once more. If it’s empty a second time in a row, ` +
        'don’t run it again and tell the person: after leaving comments, write a message in the chat.'
      )
    case 'replaced':
      return 'A newer run of flowpin wait is waiting for the comments. Nothing to do here.'
    case 'stopped':
      return 'The canvas server is stopped, so the waiting is over. Don’t start it yourself: ask the person whether they still need the canvas.'
  }
}
