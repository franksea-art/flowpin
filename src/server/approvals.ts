import { commentNodeId } from '../shared/pins.js'
import type { Approval, Comment, Iteration, PlacedNode } from '../shared/schema.js'
import { sha256 } from './files.js'
import { fingerprint } from './prepare.js'

/** What the person approved. The same comparison sets the "Changed" mark, so the two never disagree. */
export function lookOf(node: PlacedNode): string {
  return sha256(fingerprint(node))
}

/**
 * The screens of an iteration that hold their "Looks good". The mark isn't deleted when it stops being true, it just
 * doesn't count: the screen looks different, or the person asked for a change on it after approving. Once the request
 * is deleted or resolved, the mark is back.
 */
export function approvedIds(
  { iteration, nodes }: Pick<Iteration, 'iteration' | 'nodes'>,
  approvals: readonly Approval[],
  comments: readonly Comment[],
): string[] {
  const byNode = new Map(approvals.map((approval) => [approval.nodeId, approval]))
  const requests = comments.filter(
    (comment) => comment.kind === 'change' && comment.status !== 'resolved' && comment.iteration <= iteration,
  )
  return nodes
    .filter((node) => {
      const approval = byNode.get(node.id)
      if (!approval || approval.look !== lookOf(node)) return false
      return !requests.some((comment) => commentNodeId(comment) === node.id && lastRequest(comment) > approval.at)
    })
    .map((node) => node.id)
}

function lastRequest(comment: Comment): string {
  return comment.thread.findLast((message) => message.author === 'human')?.at ?? ''
}
