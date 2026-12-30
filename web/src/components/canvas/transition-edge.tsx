import { EdgeLabelRenderer, type EdgeProps } from '@xyflow/react'
import { IconAlertTriangle } from '@tabler/icons-react'
import { memo, type CSSProperties } from 'react'
import { typeClass } from '@/lib/type-scale'
import { cn } from '@/lib/utils'
import type { TransitionEdge } from './build-flow'
import { arrowPath, roundedPath } from './edge-route'

/**
 * A transition between screens. An error is more than red: dashes and an icon by the label.
 * After Play the walked ones are bolder and the rest fade; the labels stay readable on both.
 */
export const TransitionLine = memo(function TransitionLine({ data }: EdgeProps<TransitionEdge>) {
  if (!data) return null
  const { edge, route, walked } = data
  const error = edge.tone === 'error'
  const tip = route.points.at(-1)

  return (
    <>
      <path
        d={roundedPath(route.points)}
        className={cn(
          'fill-none',
          walked ? 'canvas-line-walked' : 'canvas-line',
          error ? 'stroke-edge-error canvas-line-dashed' : walked ? 'stroke-foreground' : 'stroke-edge',
          walked === false && 'opacity-40',
        )}
      />
      <path
        d={arrowPath(route.points)}
        style={tip && { transformOrigin: `${tip.x}px ${tip.y}px` }}
        className={cn(
          'canvas-arrow',
          error ? 'fill-edge-error' : walked ? 'fill-foreground' : 'fill-edge',
          walked === false && 'opacity-40',
        )}
      />
      {(edge.label || error) && (
        <EdgeLabelRenderer>
          <span
            // Screen readers already get the label from the edge's name.
            aria-hidden
            title={edge.label}
            style={
              {
                left: route.label.x,
                top: route.label.y,
                // Fixed size on screen, and no wider than the room set aside for it on the canvas.
                maxWidth: `calc(${route.labelWidth}px * var(--canvas-zoom, 1))`,
                '--label-from': route.labelFrom,
              } as CSSProperties
            }
            className={cn(
              'pointer-events-auto absolute flex h-4.5 w-max -translate-y-1/2 items-center gap-1 rounded-md border bg-surface-2 px-1.5 unzoom-label',
              typeClass('caption'),
              route.labelAlign === 'center' ? '-translate-x-1/2' : 'origin-right -translate-x-full',
              error ? 'text-error-text' : 'text-foreground',
            )}
          >
            {error && <IconAlertTriangle size={12} stroke={1.5} className="shrink-0" />}
            <span className="min-w-0 truncate">{edge.label ?? 'Error'}</span>
          </span>
        </EdgeLabelRenderer>
      )}
    </>
  )
})
