import type { CSSProperties } from 'react'
import { Heading } from '@/components/heading'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { useNodeClick } from '@/hooks/use-node-click'
import { typeClass } from '@/lib/type-scale'
import { cn } from '@/lib/utils'
import type { PlacedNode } from '@shared/schema'
import { ChangeMark } from './change-mark'
import { labelFrom } from './description-room'

/** A fork: the question in a diamond. Selection and focus outline the diamond itself, not the node's box. */
export function DecisionCard({ node }: { node: PlacedNode }) {
  const { canvas, commentMode } = useCanvasUi()
  const { label, onClick } = useNodeClick(node)
  const { width, height } = node
  return (
    <>
      <button
        type="button"
        aria-label={label}
        title={node.title}
        onClick={onClick}
        className="group/decision relative flex size-full cursor-pointer items-center justify-center text-foreground outline-none"
      >
        <svg
          aria-hidden
          data-diamond
          viewBox={`0 0 ${width} ${height}`}
          className="absolute inset-0 size-full overflow-visible"
        >
          <polygon
            points={`${width / 2},0 ${width},${height / 2} ${width / 2},${height} 0,${height / 2}`}
            strokeLinejoin="round"
            className={cn(
              'fill-surface-2 group-hover/decision:fill-surface-3 group-focus-visible/decision:canvas-stroke-focus',
              canvas.selectedNodeId === node.id ? 'canvas-stroke-selected' : 'stroke-edge/60',
              commentMode && 'group-hover/card:canvas-stroke-selected',
            )}
          />
        </svg>
        {/* Three lines tall, and at this width they still fit inside the diamond. */}
        <Heading as="span" size="subtitle" className="relative line-clamp-3 w-5/9 text-center wrap-break-word">
          {node.title}
        </Heading>
      </button>
      {/* The box corner next to the diamond is empty, but at small zoom the mark would cover the diamond too, so it sits above. */}
      <span
        style={
          { width: `calc(${width / 2}px * var(--canvas-zoom, 1))`, '--label-from': labelFrom(width) } as CSSProperties
        }
        className={cn(
          'absolute bottom-full left-0 flex origin-bottom-left whitespace-nowrap unzoom-label',
          typeClass('caption'),
        )}
      >
        <ChangeMark node={node} />
      </span>
    </>
  )
}
