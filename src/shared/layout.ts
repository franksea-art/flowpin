import type { FlowEdge, PlacedNode } from './schema.js'

/** Sizes agreed between the server (computes the layout) and the canvas (draws the cards). */
export const CARD_HEADER = 44
export const BRANCH_HEADER = 40
export const BRANCH_PADDING = 24
/** The "gutter" left of a branch frame: the line runs down it to the frame's screens. */
export const BRANCH_GUTTER = 28
/** A frame is shifted right of its screen: the trunk runs between it and the screen's left edge. */
export const BRANCH_INDENT = BRANCH_GUTTER * 2
/** Above a branch frame and between rows of frames. Lines run here, and the branch title sits here when zoomed out. */
export const BRANCH_GAP = 140
export const TEXT_LINE_HEIGHT = 18
export const TEXT_CHAR_WIDTH = 7.25
export const TEXT_PADDING = 16

export type Side = 'left' | 'right' | 'top' | 'bottom'

/** The "trunk": a vertical under a screen from which lines fan out to its branches. */
export function trunkX(parent: Pick<PlacedNode, 'x'>): number {
  return parent.x + BRANCH_INDENT - BRANCH_GUTTER
}

/**
 * Which side of a card a line leaves from and where it arrives.
 * Into a branch: down and to the left, like in a tree. Out of a branch: up, to the bottom of the card.
 * Forward: left to right. Back: around the bottom.
 */
export function edgeSides(
  from: Pick<PlacedNode, 'x' | 'branchId'>,
  to: Pick<PlacedNode, 'x' | 'branchId'>,
): { source: Side; target: Side } {
  if (to.branchId && to.branchId !== from.branchId) return { source: 'bottom', target: 'left' }
  if (from.branchId !== to.branchId) return { source: 'top', target: 'bottom' }
  if (to.x > from.x) return { source: 'right', target: 'left' }
  return { source: 'bottom', target: 'bottom' }
}

/** Edges with both ends visible: a collapsed branch hides its nodes together with their lines. */
export function visibleEdges(edges: readonly FlowEdge[], visibleNodeIds: ReadonlySet<string>): FlowEdge[] {
  return edges.filter((edge) => visibleNodeIds.has(edge.from) && visibleNodeIds.has(edge.to))
}
