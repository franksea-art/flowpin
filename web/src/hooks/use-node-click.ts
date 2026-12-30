import type { MouseEvent } from 'react'
import { spokenTitle } from '@/components/canvas/node-labels'
import { useApproval } from '@/components/canvas/use-approval'
import type { PlacedNode } from '@shared/schema'
import { useCanvasUi } from './use-canvas-ui'
import { nodeTarget } from './use-draft'

/** A click on a card or its title: in comment mode, a comment on the whole node; otherwise, the viewer. */
export function useNodeClick(node: PlacedNode) {
  const { canvas, commentMode, startComment, openViewer, screenTheme } = useCanvasUi()
  const approved = useApproval().approved.has(node.id)
  const title = spokenTitle(node, canvas.iteration?.iteration ?? 1, screenTheme, approved)
  return {
    label: commentMode ? `Comment on the whole screen: ${title}` : `Open ${title}`,
    onClick: (event: MouseEvent<HTMLButtonElement>) => {
      if (commentMode) startComment(node, nodeTarget(node))
      else openViewer(node.id, event.currentTarget)
    },
  }
}
