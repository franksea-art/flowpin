import { BRANCH_GUTTER, BRANCH_PADDING, CARD_HEADER, edgeSides, trunkX } from '@shared/layout'
import type { PlacedBranch, PlacedNode } from '@shared/schema'
import { DESCRIPTION_RISE, LINE_ABOVE, TITLE_BLOCK, TITLE_LINE } from './description-room'
import { hasPicture } from './node-labels'

export interface Point {
  x: number
  y: number
}

export interface EdgeRoute {
  points: Point[]
  label: Point
  /** Room for the label, in canvas pixels. */
  labelWidth: number
  /** The label is centered on the point or ends at it. */
  labelAlign: 'center' | 'end'
  /** Below this zoom there is no label: it would land on screenshots, their titles or nearby edges. */
  labelFrom: number
}

/**
 * The label keeps its size on screen, while its room is set aside on the canvas: the smaller the zoom, the less room.
 * The height is one line with a border; narrower than LABEL_MIN_WIDTH, even a short word can't be read.
 */
const LABEL_HEIGHT = 18
const LABEL_MIN_WIDTH = 56

/** The zoom from which the label fits into width canvas pixels and, vertically, into room from its middle to its neighbours. */
function labelFrom(width: number, room = Infinity): number {
  return Math.max(LABEL_MIN_WIDTH / width, LABEL_HEIGHT / 2 / room)
}

/**
 * A lane gap pixels above the cards. Card titles also keep their size on screen and grow up toward it:
 * the edge label fits while it and the card titles together are no taller than the gap down to the screenshots.
 */
function aboveCardsFrom(width: number, cards: readonly PlacedNode[], gap: number): number {
  const title = cards.some((node) => hasPicture(node) && node.description) ? TITLE_BLOCK : TITLE_LINE
  return Math.max(labelFrom(width), (LABEL_HEIGHT / 2 + title) / (gap + CARD_HEADER))
}

/** Where inside the gap between cards an edge turns. The levels differ so edges don't run on top of each other. */
const SPINE_TURN = 16
const SPINE_BACK = 36
const BRANCH_LANE = 12
const GATE = 40
const BACK_OFFSET = 16
const EXIT_SIDE = 16
/** Above a frame: edges arrive from the trunk along one lane and leave along another. */
const ENTRY_LANE = 40
const EXIT_LANE = 20
/** An edge out of a branch climbs next to the trunk, and under the main path it runs below all the others. */
const TRUNK_SIDE = 14
const SPINE_EXIT = 56

const right = (node: PlacedNode) => node.x + node.width
/** Top of what is drawn: above the screenshot the same card holds the title band. To route around a card, use node.y. */
const top = (node: PlacedNode) => node.y + (hasPicture(node) ? CARD_HEADER : 0)
const bottom = (node: PlacedNode) => node.y + node.height
const centerX = (node: PlacedNode) => node.x + node.width / 2
const centerY = (node: PlacedNode) => (top(node) + bottom(node)) / 2
const isRhombus = (node: PlacedNode) => node.kind === 'decision' && !hasPicture(node)
/** Top including the description: in a branch it appears only at larger zoom and barely rises above the card. */
const describedTop = (node: PlacedNode) =>
  node.y - (hasPicture(node) && node.description && !node.branchId ? DESCRIPTION_RISE : 0)

/** A point on the bottom edge. On a diamond the edge rises from the corner toward the sides. */
function onBottom(node: PlacedNode, offset: number): Point {
  const rise = isRhombus(node) ? (Math.abs(offset) * node.height) / node.width : 0
  return { x: centerX(node) + offset, y: bottom(node) - rise }
}

/** What is on the canvas. A collapsed branch keeps its area: edges stay out of it so they don't cross its header. */
export interface Placed {
  nodes: readonly PlacedNode[]
  branches: readonly PlacedBranch[]
}

/**
 * The edge's path around the cards. The server sends only card positions, and a straight line to a distant screen
 * would pass under a neighbour and read as a transition to it.
 */
export function routeEdge(from: PlacedNode, to: PlacedNode, placed: Placed): EdgeRoute {
  const { source, target } = edgeSides(from, to)
  const siblings = groupOf(from.branchId, placed)

  if (target === 'left' && source === 'bottom') return intoBranch(from, to, placed)
  if (source === 'top') return outOfBranch(from, to, placed)
  if (source === 'right') return forward(from, to, siblings)
  return back(from, to, siblings)
}

const groupOf = (branchId: string | undefined, { nodes }: Placed) => nodes.filter((node) => node.branchId === branchId)

/** The branch and the screen it hangs under. That screen may be hidden inside a collapsed branch. */
function branchWithParent(branchId: string | undefined, { nodes, branches }: Placed) {
  const branch = branches.find((item) => item.id === branchId)
  return { branch, parent: branch && nodes.find((node) => node.id === branch.from) }
}

function forward(from: PlacedNode, to: PlacedNode, siblings: readonly PlacedNode[]): EdgeRoute {
  const start = { x: right(from), y: centerY(from) }
  const end = { x: to.x, y: centerY(to) }
  const between = siblings.filter((node) => node !== from && node !== to && right(node) > start.x && node.x < end.x)
  const blocked = between.some((node) => describedTop(node) <= start.y && bottom(node) >= start.y)

  if (!blocked) {
    // Turn in the last gap before the target. Its column can hold cards wider than the target itself.
    const gapStart = Math.max(start.x, ...between.map(right).filter((edge) => edge <= end.x))
    const gapEnd = Math.min(end.x, ...between.filter((node) => right(node) > end.x && node.x > start.x).map((node) => node.x))
    const x = gapEnd > gapStart ? (gapStart + gapEnd) / 2 : end.x - GATE
    return {
      points: simplify([start, { x, y: start.y }, { x, y: end.y }, end]),
      label: { x, y: (start.y + end.y) / 2 },
      labelWidth: 150,
      labelAlign: 'center',
      labelFrom: labelFrom(150),
    }
  }

  const under = [from, to, ...between]
  const gap = LINE_ABOVE[from.branchId ? 'branch' : 'spine']
  const y = Math.min(...under.map((node) => node.y)) - gap
  const x1 = start.x + GATE
  const x2 = end.x - GATE
  return {
    points: simplify([start, { x: x1, y: start.y }, { x: x1, y }, { x: x2, y }, { x: x2, y: end.y }, end]),
    label: { x: (x1 + x2) / 2, y },
    labelWidth: 280,
    labelAlign: 'center',
    labelFrom: aboveCardsFrom(280, under, gap),
  }
}

function back(from: PlacedNode, to: PlacedNode, siblings: readonly PlacedNode[]): EdgeRoute {
  const start = onBottom(from, isRhombus(from) && from !== to ? 0 : BACK_OFFSET)
  const end = onBottom(to, isRhombus(to) && from !== to ? 0 : -BACK_OFFSET)
  const gap = from.branchId ? BRANCH_LANE : SPINE_BACK
  const y = lowest(siblings, start.x, end.x) + gap
  return {
    points: simplify([start, { x: start.x, y }, { x: end.x, y }, end]),
    label: { x: (start.x + end.x) / 2, y },
    labelWidth: 240,
    labelAlign: 'center',
    labelFrom: labelFrom(240, gap),
  }
}

/** Out of a branch, up to the main path. Straight, or along the trunk if another branch's frame is in the way. */
function outOfBranch(from: PlacedNode, to: PlacedNode, placed: Placed): EdgeRoute {
  const { points, up, y } = leaveCard(from, placed, bottom(to) + EXIT_LANE)
  const end = { x: centerX(to), y: bottom(to) }
  const direct = [{ x: up, y }, { x: end.x, y }, end]
  if (!crossesBranch(direct, placed.branches)) {
    return {
      points: simplify([...points, ...direct]),
      label: { x: (up + end.x) / 2, y },
      labelWidth: 240,
      labelAlign: 'center',
      labelFrom: labelFrom(240, EXIT_LANE),
    }
  }

  const climb = climbTrunk(from.branchId, y, placed)
  const last = climb.at(-1) ?? { x: up, y }
  const level = Math.max(lowest(groupOf(undefined, placed), last.x, end.x) + SPINE_EXIT, end.y + EXIT_LANE)
  return {
    points: simplify([...points, { x: up, y }, ...climb, { x: last.x, y: level }, { x: end.x, y: level }, end]),
    label: { x: (up + (climb[0]?.x ?? end.x)) / 2, y },
    labelWidth: 240,
    labelAlign: 'center',
    labelFrom: labelFrom(240, EXIT_LANE),
  }
}

/** From a screen to the lane above its branch frame. The title sits above the screenshot, so the edge leaves from the side. */
function leaveCard(from: PlacedNode, placed: Placed, highest = -Infinity) {
  const siblings = groupOf(from.branchId, placed)
  const { branch } = branchWithParent(from.branchId, placed)
  const branchTop = branch ? branch.y : Math.min(...siblings.map((node) => node.y))
  const y = Math.max(branchTop - EXIT_LANE, highest)
  // Above the screenshot's middle: the forward edge leaves from the middle.
  const start = hasPicture(from)
    ? { x: right(from), y: (top(from) + centerY(from)) / 2 }
    : { x: centerX(from), y: from.y }
  const above = siblings.filter((node) => node.y < from.y && node.x <= start.x && right(node) >= from.x)
  const up = hasPicture(from) ? Math.max(start.x, ...above.map(right)) + EXIT_SIDE : start.x
  return { points: [start, { x: up, y: start.y }], up, y }
}

/**
 * Along the lane to the trunk and up beside it. A nested branch first routes around the frame it hangs under:
 * its own trunk runs into a card.
 */
function climbTrunk(branchId: string | undefined, y: number, placed: Placed): Point[] {
  const { branch, parent } = branchWithParent(branchId, placed)
  if (!branch || !parent) return []
  const outer = placed.branches.find((item) => item.id === parent.branchId)
  if (outer) {
    const x = outer.x + outer.width + EXIT_SIDE
    const above = outer.y - EXIT_LANE
    return [{ x, y }, { x, y: above }, ...climbTrunk(outer.id, above, placed)]
  }
  const trunk = trunkX(parent)
  return [{ x: trunk + (branch.x > trunk ? TRUNK_SIDE : -TRUNK_SIDE), y }]
}

/**
 * Down the trunk of its screen, along the lane above the frame to the gutter on the frame's left, then inside:
 * into the first card from the side, into the others from above. For a frame right next to the trunk, the gutter is the trunk.
 */
function intoBranch(from: PlacedNode, to: PlacedNode, placed: Placed): EdgeRoute {
  const { branch, parent } = branchWithParent(to.branchId, placed)
  const inside = groupOf(to.branchId, placed)
  const first = Math.min(...inside.map((node) => node.x))
  const gutter = first - BRANCH_PADDING - BRANCH_GUTTER
  const trunk = parent ? trunkX(parent) : gutter
  const end = { x: to.x, y: centerY(to) }
  const above = (branch?.y ?? Math.min(...inside.map((node) => node.y))) - ENTRY_LANE
  const down = approach(from, parent, { trunk, gutter, above, below: end.y }, placed)

  if (to.x <= first + 1) {
    const rise = 28
    return {
      points: simplify([...down, { x: gutter, y: end.y }, end]),
      label: { x: first - 30, y: end.y - rise },
      labelWidth: 150,
      labelAlign: 'end',
      labelFrom: labelFrom(150, rise),
    }
  }

  const lane = Math.min(...inside.map((node) => node.y)) - BRANCH_LANE
  const gate = end.x - GATE
  const drop = 40
  return {
    points: simplify([...down, { x: gutter, y: lane }, { x: gate, y: lane }, { x: gate, y: end.y }, end]),
    label: { x: end.x - 90, y: lane + drop },
    labelWidth: 150,
    labelAlign: 'center',
    labelFrom: labelFrom(150, drop),
  }
}

/** From a screen to the gutter by the frame: usually along the trunk that starts under that same screen. */
function approach(
  from: PlacedNode,
  parent: PlacedNode | undefined,
  { trunk, gutter, above, below }: { trunk: number; gutter: number; above: number; below: number },
  placed: Placed,
): Point[] {
  const along = [{ x: trunk, y: above }, { x: gutter, y: above }]
  // From a neighbouring branch: other frames may sit under the card, so the edge leaves above its own frame.
  if (from.branchId && parent && parent.branchId !== from.branchId) {
    const { points, up, y } = leaveCard(from, placed)
    const direct = [{ x: up, y }, { x: gutter, y }]
    if (!crossesBranch([...direct, { x: gutter, y: below }], placed.branches)) return [...points, ...direct]

    const own = branchWithParent(from.branchId, placed).parent
    if (own && own.branchId === parent.branchId) {
      const side = trunkX(own)
      const climb = [...points, { x: up, y }, { x: side, y }]
      if (own === parent) return [...climb, ...along]
      const level = lowest(groupOf(own.branchId, placed), side, trunk) + (own.branchId ? BRANCH_LANE : SPINE_TURN)
      return [...climb, { x: side, y: level }, { x: trunk, y: level }, ...along]
    }
  }
  const startX = trunk > from.x + 12 && trunk < right(from) - 12 && !isRhombus(from) ? trunk : centerX(from)
  const turn = lowest(groupOf(from.branchId, placed), startX, trunk) + (from.branchId ? BRANCH_LANE : SPINE_TURN)
  return [{ x: startX, y: bottom(from) }, { x: startX, y: turn }, { x: trunk, y: turn }, ...along]
}

/** Whether the path touches any branch frame. */
function crossesBranch(points: readonly Point[], branches: readonly PlacedBranch[]): boolean {
  return points.slice(1).some((point, i) => {
    const before = points[i]!
    const x1 = Math.min(before.x, point.x)
    const x2 = Math.max(before.x, point.x)
    const y1 = Math.min(before.y, point.y)
    const y2 = Math.max(before.y, point.y)
    return branches.some((box) => x1 < box.x + box.width && x2 > box.x && y1 < box.y + box.height && y2 > box.y)
  })
}

/** The lowest card bottom within the span: a horizontal run below it touches nothing. */
function lowest(nodes: readonly PlacedNode[], x1: number, x2: number): number {
  const [left, end] = x1 < x2 ? [x1, x2] : [x2, x1]
  return Math.max(...nodes.filter((node) => right(node) >= left && node.x <= end).map(bottom))
}

/** Drops duplicate points and points on a straight run: rounding would break on them. */
function simplify(points: Point[]): Point[] {
  const result: Point[] = []
  for (const point of points) {
    const last = result.at(-1)
    if (last && Math.abs(last.x - point.x) < 1 && Math.abs(last.y - point.y) < 1) continue
    const before = result.at(-2)
    const straight =
      before && last && ((before.x === last.x && last.x === point.x) || (before.y === last.y && last.y === point.y))
    if (straight) result.pop()
    result.push(point)
  }
  return result
}

export function roundedPath(points: readonly Point[], radius = 12): string {
  return points
    .map((point, i) => {
      const before = points[i - 1]
      const after = points[i + 1]
      if (!before) return `M${point.x} ${point.y}`
      if (!after) return `L${point.x} ${point.y}`
      const r = Math.min(radius, distance(before, point) / 2, distance(point, after) / 2)
      const enter = towards(point, before, r)
      const leave = towards(point, after, r)
      return `L${enter.x} ${enter.y}Q${point.x} ${point.y} ${leave.x} ${leave.y}`
    })
    .join('')
}

/** Arrowhead pointing along the last segment. */
export function arrowPath(points: readonly Point[], size = 9): string {
  const tip = points.at(-1)
  const before = points.at(-2)
  if (!tip || !before) return ''
  const base = towards(tip, before, size)
  const dx = ((tip.y - base.y) / size) * (size * 0.6)
  const dy = ((tip.x - base.x) / size) * (size * 0.6)
  return `M${tip.x} ${tip.y}L${base.x - dx} ${base.y + dy}L${base.x + dx} ${base.y - dy}Z`
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

function towards(from: Point, to: Point, length: number): Point {
  const total = distance(from, to) || 1
  return { x: from.x + ((to.x - from.x) * length) / total, y: from.y + ((to.y - from.y) * length) / total }
}
