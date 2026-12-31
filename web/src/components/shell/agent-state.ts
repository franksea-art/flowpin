import type { CanvasComment } from '@shared/api'

/** The agent works without telling the server, so a short silence means nothing. */
const SILENT_AFTER_MS = 15 * 60_000

export type AgentState = 'untaken' | 'taken' | 'silent' | 'good' | 'waiting'

interface AgentFacts {
  /** Comments where it's the agent's turn: sent or picked up. */
  withAgent: readonly Pick<CanvasComment, 'status' | 'fromRepository'>[]
  screens: number
  /** Screens with the "Looks good" mark. */
  approved: number
  /** Comments of the flow that aren't resolved, drafts included. */
  unresolved: number
  /** Not on an earlier iteration: "Looks good" there says nothing about the flow as it is now. */
  canComment: boolean
  waiting: boolean
  /** AppState.agentActedAt. */
  actedAt?: string
  now: number
}

interface AgentView {
  state: AgentState
  text: string
  /**
   * What to paste into the chat, where the agent won't go on by itself. The person doesn't see it before pasting,
   * so nothing from the flow goes in: a title can come from someone else's repository.
   */
  phrase?: string
}

export function agentView(facts: AgentFacts): AgentView | undefined {
  const { waiting, actedAt, now } = facts
  // Comments that came with the repository are with someone else's agent: this one never gets them.
  const own = facts.withAgent.filter((comment) => !comment.fromRepository)
  const untaken = own.filter((comment) => comment.status === 'open').length
  const taken = own.filter((comment) => comment.status === 'acknowledged').length

  if (untaken > 0 && !waiting) {
    return { state: 'untaken', text: `Not picked up yet: ${untaken}`, phrase: 'Pick up my comments from Flowpin' }
  }
  if (taken > 0) {
    // Waiting doesn't mean it's on them: an agent waits for new comments, and these may be left from a closed session.
    const silent = actedAt === undefined || now - Date.parse(actedAt) > SILENT_AFTER_MS
    if (!silent) return { state: 'taken', text: `With the agent: ${taken}` }
    return {
      state: 'silent',
      text: `No answer yet: ${taken}`,
      phrase: 'Go on with my comments on Flowpin: the ones with status “acknowledged” aren’t answered yet.',
    }
  }
  if (facts.canComment && facts.screens > 0 && facts.approved === facts.screens && facts.unresolved === 0) {
    return {
      state: 'good',
      text: 'All looks good',
      phrase: 'I’ve looked through the flow on Flowpin: every screen looks good. Go on.',
    }
  }
  if (waiting) return { state: 'waiting', text: 'Agent is waiting' }
  return undefined
}
