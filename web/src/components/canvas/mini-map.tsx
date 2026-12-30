import { MiniMap as FlowMiniMap, useNode, type MiniMapNodeProps } from '@xyflow/react'
import { memo } from 'react'
import { Plaque } from '@/components/plaque'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { useHotkey } from '@/hooks/use-hotkey'
import { SHORTCUTS } from '@/lib/shortcuts'
import { cn } from '@/lib/utils'
import type { CanvasNode } from './build-flow'
import { changeLabel } from './node-labels'

const PADDING = 8

/** The whole flow in a corner of the canvas. Drag the map or click where to go. M hides and shows it. */
export function MiniMap() {
  const { panels, viewport, viewerNode } = useCanvasUi()
  const { docked, map, toggleMap } = panels

  useHotkey(SHORTCUTS.minimap.keys, () => {
    if (docked && !viewerNode) toggleMap()
  })

  if (!map) return null
  return (
    <Plaque className="absolute z-10" style={{ ...map, padding: PADDING }}>
      <FlowMiniMap
        ariaLabel="Flow minimap"
        pannable
        width={map.width - PADDING * 2}
        height={map.height - PADDING * 2}
        // Slack for the frame's stroke. The larger it is, the more the frame lags behind the pointer.
        offsetScale={2}
        nodeComponent={MapNode}
        // The panel's own color: dims what's outside the frame and is invisible over empty space.
        maskColor="color-mix(in oklab, var(--surface-2) 30%, transparent)"
        maskStrokeColor="var(--foreground)"
        maskStrokeWidth={1.5}
        onClick={(_, point) => viewport.centerOn(point)}
        className="static m-0 cursor-pointer touch-none bg-transparent"
      />
    </Plaque>
  )
}

/** A node on the map: a screen is a rectangle, a fork a diamond, a branch a frame around its screens. */
const MapNode = memo(function MapNode({ id, x, y, width, height }: MiniMapNodeProps) {
  const { canvas } = useCanvasUi()
  const node = useNode<CanvasNode>(id)
  if (!node) return null

  const box = { x, y, width, height, rx: 24, vectorEffect: 'non-scaling-stroke' }
  if (node.type === 'branch') return <rect {...box} className="fill-hover stroke-edge" />

  const { kind, state, change } = node.data.node
  const selected = canvas.selectedNodeId === id
  // Same signs as on the card: new is filled, changed is outlined, so they differ without color.
  const marked = !selected && state !== 'error' && changeLabel(node.data.node, canvas.iteration?.iteration ?? 1)
  const look = cn(
    state === 'error'
      ? 'fill-edge-error'
      : selected
        ? 'fill-fluid-accent'
        : marked && change === 'new'
          ? 'fill-change-new'
          : 'fill-muted-foreground',
    selected && 'stroke-fluid-accent stroke-2',
    marked && change === 'changed' && 'stroke-change-changed stroke-2',
  )
  if (kind !== 'decision') return <rect {...box} className={look} />
  return (
    <polygon
      points={`${x + width / 2},${y} ${x + width},${y + height / 2} ${x + width / 2},${y + height} ${x},${y + height / 2}`}
      vectorEffect="non-scaling-stroke"
      className={look}
    />
  )
})
