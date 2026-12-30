import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { commentNodeId } from '@shared/pins'
import type { Comment } from '@shared/schema'
import { newestFirst, turnOf } from './comment-info'

/**
 * After "Resolve", the next one from "Waiting for you" in list order: work through them without going back to the list.
 * In the viewer, the same screen comes first, then the others. When none are left, the list.
 */
export function useOpenNextWaiting(): (done: Comment) => void {
  const { canvas, viewerNode, viewerScope, viewerOpener, openViewer, selectComment } = useCanvasUi()

  return (done) => {
    const nodes = canvas.iteration?.nodes ?? []
    // The viewer can only open a comment on a screen in this iteration.
    const pool = viewerNode
      ? canvas.comments.filter((comment) => nodes.some((node) => node.id === commentNodeId(comment)))
      : canvas.everyComment
    const order = newestFirst(pool.filter((comment) => turnOf(comment) === 'you' || comment.id === done.id))
    const at = order.findIndex((comment) => comment.id === done.id)
    const rest = [...order.slice(at + 1), ...order.slice(0, Math.max(at, 0))].filter((comment) => comment.id !== done.id)
    const next = (viewerNode && rest.find((comment) => commentNodeId(comment) === viewerNode.id)) || rest[0]

    if (!next) return selectComment(undefined)
    const nodeId = commentNodeId(next)
    if (viewerNode && nodeId && nodeId !== viewerNode.id) {
      const changed = nodes.find((node) => node.id === nodeId)?.change === 'changed'
      openViewer(nodeId, viewerOpener.current ?? undefined, viewerScope === 'changed' && changed ? 'changed' : 'all')
    }
    selectComment(next, 'list')
  }
}
