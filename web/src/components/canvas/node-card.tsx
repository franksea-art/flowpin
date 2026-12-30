import { Handle, Position, type NodeProps } from '@xyflow/react'
import { memo } from 'react'
import { NodePins } from '@/components/comments/pin-layer'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { cn } from '@/lib/utils'
import { CARD_HEADER } from '@shared/layout'
import type { CardNode } from './build-flow'
import { CardHeader } from './card-header'
import { DecisionCard } from './decision-card'
import { hasPicture } from './node-labels'
import { NoteCard } from './note-card'
import { ScreenMenuArea } from './screen-menu'
import { ScreenSurface } from './screen-surface'

export const NodeCard = memo(function NodeCard({ data: { node } }: NodeProps<CardNode>) {
  const { canvas, commentMode } = useCanvasUi()
  const outline = cn(
    canvas.selectedNodeId === node.id && 'canvas-outline',
    commentMode && 'group-hover/card:canvas-outline',
  )
  const handles = (
    <>
      {/* React Flow draws an edge only between nodes with handles. The edges compute their own path. */}
      <Handle type="target" position={Position.Left} isConnectable={false} className="pointer-events-none opacity-0" />
      <Handle type="source" position={Position.Right} isConnectable={false} className="pointer-events-none opacity-0" />
    </>
  )

  if (hasPicture(node)) {
    return (
      <ScreenMenuArea nodeId={node.id} className="group/card relative size-full">
        {handles}
        <CardHeader node={node} />
        <div
          style={{ top: CARD_HEADER }}
          // While its menu is open the pointer is on the menu, so the screen it belongs to stays marked.
          className={cn('absolute inset-x-0 bottom-0 rounded-md canvas-hairline group-data-open/card:canvas-outline', outline)}
        >
          <ScreenSurface node={node} place="canvas" />
        </div>
      </ScreenMenuArea>
    )
  }
  return (
    <div className="group/card relative size-full">
      {handles}
      {node.kind === 'decision' ? (
        <DecisionCard node={node} />
      ) : (
        <div className={cn('size-full rounded-lg', outline)}>
          <NoteCard node={node} />
        </div>
      )}
      <NodePins
        node={node}
        place="canvas"
        className="absolute right-0 bottom-full origin-bottom-right pb-2 unzoom"
      />
    </div>
  )
})
