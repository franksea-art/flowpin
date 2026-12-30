import type { Edge, Node, Rect } from '@xyflow/react'
import type { Walked } from '@/components/play/play-path'
import { BRANCH_HEADER, visibleEdges } from '@shared/layout'
import type { FlowEdge, Iteration, PlacedBranch, PlacedNode } from '@shared/schema'
import { LABEL_HALF } from './description-room'
import { routeEdge, type EdgeRoute } from './edge-route'
import { KIND_LABEL } from './node-labels'

export type CardNode = Node<{ node: PlacedNode }, 'card'>
export type BranchNode = Node<{ branch: PlacedBranch; collapsed: boolean }, 'branch'>
export type CanvasNode = CardNode | BranchNode
/** walked is set only while a played path is shown: true on the path, false off it. */
export type TransitionEdge = Edge<{ edge: FlowEdge; route: EdgeRoute; walked?: boolean }, 'transition'>

const COLLAPSED_WIDTH = 360

/** Nodes and edges for React Flow. Positions and sizes are the server's; a collapsed branch keeps only its header. */
export function buildFlow(
  iteration: Iteration,
  collapsed: ReadonlySet<string>,
): { nodes: CanvasNode[]; edges: TransitionEdge[] } {
  const visible = iteration.nodes.filter((node) => !node.branchId || !collapsed.has(node.branchId))
  const byId = new Map(visible.map((node) => [node.id, node]))
  const titles = new Map(iteration.nodes.map((node) => [node.id, node.title]))
  const branches = new Map(iteration.branches.map((branch) => [branch.id, branch]))

  const nodes: CanvasNode[] = []
  for (const node of iteration.nodes) {
    // The frame goes before its screens, so Tab reaches its header first.
    const branch = node.branchId ? branches.get(node.branchId) : undefined
    if (branch) {
      nodes.push(branchNode(branch, collapsed.has(branch.id)))
      branches.delete(branch.id)
    }
    if (byId.has(node.id)) nodes.push(cardNode(node))
  }

  // Edges into branches share one trunk. Error edges go under the others, or the red dashes would paint the whole trunk.
  const errorsFirst = visibleEdges(iteration.edges, new Set(byId.keys())).sort(
    (a, b) => Number(b.tone === 'error') - Number(a.tone === 'error'),
  )
  const edges = errorsFirst.flatMap((edge): TransitionEdge[] => {
    const from = byId.get(edge.from)
    const to = byId.get(edge.to)
    if (!from || !to) return []
    return [
      {
        id: edge.id,
        type: 'transition',
        source: edge.from,
        target: edge.to,
        data: { edge, route: routeEdge(from, to, { nodes: visible, branches: iteration.branches }) },
        // Under branch frames: the branch header on its plate covers the line, not the other way round. The frame is see-through, so the line shows.
        zIndex: -2,
        ariaLabel: [
          `${edge.tone === 'error' ? 'Error' : 'Transition'}: ${titles.get(edge.from)} → ${titles.get(edge.to)}`,
          edge.label,
        ]
          .filter(Boolean)
          .join('. '),
        domAttributes: { 'aria-roledescription': 'transition' },
      },
    ]
  })

  return { nodes, edges }
}

function cardNode(node: PlacedNode): CardNode {
  return {
    id: node.id,
    type: 'card',
    position: { x: node.x, y: node.y },
    ...fixedSize(node.width, node.height),
    data: { node },
    ariaRole: 'group',
    ariaLabel: node.title,
    domAttributes: { 'aria-roledescription': KIND_LABEL[node.kind] },
    // Without dragging and selection React Flow turns off pointer events on the node, but it has buttons inside.
    style: { pointerEvents: 'all' },
  }
}

function branchNode(branch: PlacedBranch, collapsed: boolean): BranchNode {
  return {
    id: `branch:${branch.id}`,
    type: 'branch',
    position: { x: branch.x, y: branch.y },
    ...(collapsed
      ? fixedSize(Math.min(branch.width, COLLAPSED_WIDTH), BRANCH_HEADER)
      : fixedSize(branch.width, branch.height)),
    data: { branch, collapsed },
    zIndex: -1,
    ariaRole: 'group',
    ariaLabel: branch.title,
    domAttributes: { 'aria-roledescription': 'branch' },
  }
}

/**
 * After Play: cards off the path fade, lines on it get bolder. Neither is a color, so it reads in both themes.
 * The card data stays the same object, so the cards themselves don't re-render.
 */
export function markWalked(flow: ReturnType<typeof buildFlow>, walked: Walked): ReturnType<typeof buildFlow> {
  return {
    nodes: flow.nodes.map((node) =>
      node.type === 'card' && !walked.nodes.has(node.id) ? { ...node, className: 'canvas-unwalked' } : node,
    ),
    edges: flow.edges.map((edge) => (edge.data ? { ...edge, data: { ...edge.data, walked: walked.edges.has(edge.id) } } : edge)),
  }
}

/** measured goes with the size: otherwise React Flow re-measures the nodes on every new iteration and the edges flicker. */
function fixedSize(width: number, height: number) {
  return { width, height, measured: { width, height } }
}

/** The whole flow: the cards, plus the edges that detour above and below them, with their labels. */
export function flowBounds({ nodes, edges }: ReturnType<typeof buildFlow>): Rect {
  const cards = boundsOf(nodes)
  const levels = edges.flatMap((edge) => edge.data?.route.points.map((point) => point.y) ?? [])
  const top = Math.min(cards.y, ...levels.map((y) => y - LABEL_HALF))
  const bottom = Math.max(cards.y + cards.height, ...levels.map((y) => y + LABEL_HALF))
  return { ...cards, y: top, height: bottom - top }
}

export function boundsOf(nodes: readonly CanvasNode[]): Rect {
  const x = Math.min(...nodes.map((node) => node.position.x))
  const y = Math.min(...nodes.map((node) => node.position.y))
  return {
    x,
    y,
    width: Math.max(...nodes.map((node) => node.position.x + (node.width ?? 0))) - x,
    height: Math.max(...nodes.map((node) => node.position.y + (node.height ?? 0))) - y,
  }
}
