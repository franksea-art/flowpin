import { ReactFlow, useViewportStore } from '@xyflow/react'
import { useMemo, useState, type CSSProperties, type FocusEvent, type ReactNode } from 'react'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { MAX_ZOOM, MIN_ZOOM } from '@/hooks/use-viewport-controls'
import { cn } from '@/lib/utils'
import type { Iteration, PlacedNode } from '@shared/schema'
import { BranchFrame } from './branch-frame'
import { boundsOf, buildFlow, flowBounds, markWalked } from './build-flow'
import { MiniMap } from './mini-map'
import { NodeCard } from './node-card'
import { ScreenContextMenu } from './screen-menu'
import { TransitionLine } from './transition-edge'
import { useHand } from './use-hand'

const nodeTypes = { card: NodeCard, branch: BranchFrame }
const edgeTypes = { transition: TransitionLine }
// The library's attribution covered edges and panels. The MIT license doesn't require it on the canvas, and README credits the library.
const PRO_OPTIONS = { hideAttribution: true }

/** The canvas of one flow. A new iteration arrives here too and keeps the position and zoom. */
export function CanvasView({ iteration }: { iteration: Iteration }) {
  const { canvas, collapsedBranches, viewport, showNode, draft, panels, viewerNode, play, played } = useCanvasUi()
  const { covered, map } = panels
  const built = useMemo(() => buildFlow(iteration, collapsedBranches), [iteration, collapsedBranches])
  const { nodes, edges } = useMemo(() => (played ? markWalked(built, played) : built), [built, played])
  const [placed, setPlaced] = useState(false)
  const hand = useHand(viewerNode === undefined && play === undefined)

  const place = () => {
    const selected = iteration.nodes.find((node) => node.id === canvas.selectedNodeId)
    if (selected) viewport.goTo(selected, { animate: false })
    else viewport.overview(flowBounds({ nodes, edges }), firstScreen(iteration), { animate: false })
    setPlaced(true)
  }

  // Tab can land on a card off screen or under a panel. The browser can't scroll the canvas, so we move it ourselves.
  const revealFocused = (event: FocusEvent<HTMLDivElement>) => {
    const { target, currentTarget } = event
    if (!currentTarget.contains(target) || !target.matches(':focus-visible')) return
    const box = target.getBoundingClientRect()
    const view = currentTarget.getBoundingClientRect()
    const underMap =
      map !== undefined &&
      box.right <= view.left + map.left + map.width &&
      box.top >= view.bottom - map.bottom - map.height
    const visible =
      !underMap &&
      box.right > view.left + covered.left &&
      box.left < view.right - covered.right &&
      box.bottom > view.top + covered.top &&
      box.top < view.bottom - covered.bottom
    const id = target.closest<HTMLElement>('.react-flow__node')?.dataset.id
    if (visible || !id) return
    const node = nodes.find((item) => item.id === id)
    if (node?.type === 'branch') viewport.goTo(boundsOf([node]))
    else showNode(id)
  }

  return (
    <ScreenContextMenu>
      <ZoomScope hand={hand} onFocus={revealFocused}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onInit={place}
          onPaneClick={draft.dropEmpty}
          className={cn(!placed && 'invisible')}
          aria-label={`Flow “${iteration.title}”`}
          nodesDraggable={false}
          nodesConnectable={false}
          nodesFocusable={false}
          edgesFocusable={false}
          elementsSelectable={false}
          disableKeyboardA11y
          deleteKeyCode={null}
          selectionKeyCode={null}
          multiSelectionKeyCode={null}
          panActivationKeyCode={null}
          panOnScroll
          panOnScrollSpeed={1}
          // Hands shake: without slack a click on a card turns into a canvas pan and the pin isn't placed.
          paneDragThreshold={4}
          zoomOnDoubleClick={false}
          minZoom={MIN_ZOOM}
          maxZoom={MAX_ZOOM}
          proOptions={PRO_OPTIONS}
        >
          <MiniMap />
        </ReactFlow>
      </ZoomScope>
    </ScreenContextMenu>
  )
}

/** Start of the main path: where you start reading a flow too big to make out as a whole. */
function firstScreen(iteration: Iteration): PlacedNode | undefined {
  const spine = iteration.nodes.filter((node) => !node.branchId)
  return (spine.length > 0 ? spine : iteration.nodes).reduce<PlacedNode | undefined>(
    (first, node) => (!first || node.x < first.x || (node.x === first.x && node.y < first.y) ? node : first),
    undefined,
  )
}

interface ZoomScopeProps {
  hand: boolean
  children: ReactNode
  onFocus: (event: FocusEvent<HTMLDivElement>) => void
}

/** Passes the zoom to CSS apart from the canvas, so cards don't re-render on every wheel move. */
function ZoomScope({ hand, children, onFocus }: ZoomScopeProps) {
  const zoom = useViewportStore((state) => state.transform[2])
  return (
    <div
      className={cn('size-full', hand && 'canvas-hand')}
      style={{ '--canvas-zoom': zoom } as CSSProperties}
      onFocus={onFocus}
    >
      {children}
    </div>
  )
}
