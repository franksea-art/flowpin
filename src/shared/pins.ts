import type { CanvasComment } from './api.js'
import type { Comment, Iteration } from './schema.js'

/** The screen a comment belongs to. A comment on a transition or a flow has none. */
export function commentNodeId(comment: Comment): string | undefined {
  return 'nodeId' in comment.target ? comment.target.nodeId : undefined
}

/** A reply waits for "Send to agent", whoever wrote the comment. */
export function hasUnsentReply({ thread }: Comment): boolean {
  return thread.some((message) => message.unsent)
}

/** Whether a comment holds something the person hasn't sent to the agent: the draft itself, a reply or someone else's words. */
export function hasUnsent(comment: CanvasComment): boolean {
  if (comment.fromRepository !== undefined) return isHeld(comment)
  return comment.status === 'draft' || hasUnsentReply(comment)
}

/** It came with the repository and waits for "Send to agent": all of it or a reply in it. A resolved one is out of sight. */
export function isHeld(comment: CanvasComment): boolean {
  const { fromRepository, status } = comment
  if (fromRepository === undefined || status === 'resolved') return false
  return status === 'open' || status === 'draft' || hasUnsentReply(comment)
}

/**
 * Which comments are visible on an iteration: placed on it or carried over from earlier ones.
 * A resolved comment isn't carried past the iteration it was resolved on.
 * "Lost" comments are the ones whose screen no longer exists in this iteration.
 */
export function commentsOnIteration<T extends Comment>(
  comments: readonly T[],
  iteration: Pick<Iteration, 'iteration' | 'nodes'>,
): { placed: T[]; lost: T[] } {
  const nodeIds = new Set(iteration.nodes.map((node) => node.id))
  const placed: T[] = []
  const lost: T[] = []
  for (const comment of comments) {
    if (comment.iteration > iteration.iteration) continue
    if (
      comment.status === 'resolved' &&
      iteration.iteration > (comment.resolvedInIteration ?? comment.iteration)
    ) {
      continue
    }
    const nodeId = commentNodeId(comment)
    if (nodeId !== undefined && !nodeIds.has(nodeId)) lost.push(comment)
    else placed.push(comment)
  }
  return { placed, lost }
}
