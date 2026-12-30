import { createRequire } from 'node:module'
import type { ELK, ElkNode } from 'elkjs/lib/elk-api.js'
import {
  BRANCH_GAP,
  BRANCH_GUTTER,
  BRANCH_HEADER,
  BRANCH_INDENT,
  BRANCH_PADDING,
  CARD_HEADER,
  TEXT_CHAR_WIDTH,
  TEXT_LINE_HEIGHT,
  TEXT_PADDING,
  trunkX,
} from '../shared/layout.js'
import type { FlowBranch, FlowEdge, PlacedBranch, PlacedNode } from '../shared/schema.js'

// elkjs is CommonJS with the class in module.exports; bundlers disagree on how an ESM import exposes it.
const ElkConstructor = createRequire(import.meta.url)('elkjs/lib/elk.bundled.js') as new () => ELK
const elk = new ElkConstructor()

const LAYER_GAP = 180
const NODE_GAP = 80
/** Between frames in a row: left of each one runs its line with a label. */
const COLUMN_GAP = 190
/** From the trunk to the frame on its left: the label of the line to the right-hand frame sits on this side of the trunk. */
const LEFT_GAP = COLUMN_GAP - BRANCH_GUTTER
/** A frame ends before someone else's trunk. Exactly this much is left when a branch has as many screens as the row above it. */
const TRUNK_MARGIN = LAYER_GAP - BRANCH_PADDING * 2 - BRANCH_GUTTER

export type UnplacedNode = Omit<PlacedNode, 'x' | 'y' | 'width' | 'height' | 'branchId'>

interface Box {
  x: number
  y: number
  width: number
  height: number
}

function nodeSize(node: Pick<UnplacedNode, 'kind' | 'asset' | 'text' | 'description'>): { width: number; height: number } {
  if (node.asset) {
    const ratio = node.asset.height / node.asset.width
    let width = ratio > 1.2 ? 280 : 520
    // A long full page: narrow the card, but keep it readable. The image is never cropped, pin percentages are measured on it.
    if (width * ratio > 1200) width = Math.max(260, Math.round(1200 / ratio))
    return { width, height: Math.round(width * ratio) + CARD_HEADER }
  }
  if (node.text !== undefined) {
    const lines = node.text.split('\n')
    const columns = Math.max(40, ...lines.map((line) => line.length))
    return {
      width: Math.ceil(columns * TEXT_CHAR_WIDTH) + TEXT_PADDING * 2,
      height: Math.max(4, lines.length) * TEXT_LINE_HEIGHT + TEXT_PADDING * 2 + CARD_HEADER,
    }
  }
  if (node.kind === 'decision') return { width: 220, height: 140 }
  const descriptionLines = Math.ceil((node.description?.length ?? 0) / 34)
  return { width: 260, height: 84 + Math.min(10, descriptionLines) * 20 }
}

/** A branch frame together with the branches hanging on its screens. Coordinates are relative to the frame's corner. */
interface Block {
  width: number
  height: number
  frames: Map<string, Box>
  nodes: Map<string, Box>
}

interface Row {
  y: number
  height: number
  /** The edge farthest from the trunk. */
  edge: number
}

/** The main path runs left to right; branches sit under their screen, in rows on both sides of the trunk. The agent sends no coordinates. */
export async function layoutFlow(
  nodes: UnplacedNode[],
  edges: FlowEdge[],
  branches: FlowBranch[],
): Promise<{ nodes: PlacedNode[]; branches: PlacedBranch[] }> {
  const branchOf = new Map<string, string>()
  for (const branch of branches) for (const id of branch.nodes) branchOf.set(id, branch.id)

  const sizes = new Map(nodes.map((node) => [node.id, nodeSize(node)]))
  const spine = nodes.filter((node) => !branchOf.has(node.id)).map((node) => node.id)
  const placed = await layoutGroup(spine, edges, sizes)
  const frames = new Map<string, Box>()

  const seen = new Set<string>()
  const buildBlock = async (branch: FlowBranch): Promise<Block> => {
    seen.add(branch.id)
    const inner = await layoutGroup(branch.nodes, edges, sizes)
    const size = extent(inner.values())
    const frame: Box = {
      x: 0,
      y: 0,
      width: size.width + BRANCH_PADDING * 2,
      height: size.height + BRANCH_PADDING * 2 + BRANCH_HEADER,
    }
    const block: Block = { width: 0, height: 0, frames: new Map([[branch.id, frame]]), nodes: new Map() }
    for (const [id, box] of inner) {
      block.nodes.set(id, { ...box, x: box.x + BRANCH_PADDING, y: box.y + BRANCH_HEADER + BRANCH_PADDING })
    }
    // Right to left: a long left branch drops below the right one, and its line doesn't cross other frames.
    const nested = branches
      .filter((item) => !seen.has(item.id) && block.nodes.has(item.from))
      .sort((a, b) => block.nodes.get(b.from)!.x - block.nodes.get(a.from)!.x)
    for (const item of nested) {
      if (seen.has(item.id)) continue
      const child = await buildBlock(item)
      const x = block.nodes.get(item.from)!.x + BRANCH_INDENT
      addBlock(block, child, x, bottomUnder(block.frames.values(), rightRange(x, child.width), frame.height) + BRANCH_GAP)
    }
    return Object.assign(block, extent(block.frames.values()))
  }

  const parents = new Map<string, Block[]>()
  for (const branch of branches) {
    if (!placed.has(branch.from)) continue
    parents.set(branch.from, [...(parents.get(branch.from) ?? []), await buildBlock(branch)])
  }
  const spineSize = extent(placed.values())
  placeBranches(
    [...parents].map(([id, blocks]) => ({ x: placed.get(id)!.x, blocks })),
    spineSize,
    (block, x, y) => addBlock({ frames, nodes: placed }, block, x, y),
  )

  // Branches that hang on each other in a circle are attached to the start, so no screens get lost.
  for (const branch of branches) {
    if (seen.has(branch.id)) continue
    const block = await buildBlock(branch)
    const range = rightRange(BRANCH_INDENT, block.width)
    addBlock({ frames, nodes: placed }, block, BRANCH_INDENT, bottomUnder(frames.values(), range, spineSize.height) + BRANCH_GAP)
  }

  return {
    nodes: nodes.map((node) => ({ ...node, branchId: branchOf.get(node.id), ...placed.get(node.id)! })),
    branches: branches.map((branch) => ({ ...branch, ...frames.get(branch.id)! })),
  }
}

/**
 * Each screen's branches go in rows to the right and left of its trunk, in the order the agent gave them.
 * A frame that would sit under someone else's trunk or frame moves below them: lines never cross cards.
 */
function placeBranches(
  parents: { x: number; blocks: Block[] }[],
  spine: { width: number; height: number },
  put: (block: Block, x: number, y: number) => void,
): void {
  const ordered = [...parents].sort((a, b) => a.x - b.x)
  const rightLimit = (parent: { x: number }) => {
    const next = ordered.find((other) => other.x > parent.x)
    return next ? trunkX(next) - TRUNK_MARGIN : undefined
  }
  // A frame wider than the space up to the next trunk only fits below the neighbor's branches, so it waits for them.
  const isWide = (parent: { x: number; blocks: Block[] }) => {
    const limit = rightLimit(parent)
    return limit !== undefined && parent.blocks.some((block) => parent.x + BRANCH_INDENT + block.width > limit)
  }
  const wide = ordered.filter(isWide)
  /** Occupied areas: frames, and trunks with their lines down to the lowest row. */
  const taken: Box[] = []

  for (const parent of ordered) {
    if (wide.includes(parent)) continue
    const { x, blocks } = parent
    const trunk = trunkX(parent)
    const first = x + BRANCH_INDENT
    const limits = {
      left: Math.max(0, ...wide.filter((other) => other.x < x).map((other) => trunkX(other) + BRANCH_INDENT)),
      right: rightLimit(parent) ?? Math.max(spine.width, ...blocks.map((block) => first + block.width)),
    }
    const rows: Record<'left' | 'right', Row[]> = { left: [], right: [] }
    const own: Box[] = []

    const inRow = (side: 'left' | 'right', block: Block) => {
      const row = rows[side].at(-1)
      if (!row) return undefined
      const at = side === 'right' ? row.edge + COLUMN_GAP : row.edge - COLUMN_GAP - block.width
      return fits(side, at, block) && under(side, at, block) <= row.y ? { side, x: at, y: row.y, row } : undefined
    }
    const newRow = (side: 'left' | 'right', block: Block) => {
      const last = rows[side].at(-1)
      const at = side === 'right' ? first : trunk - LEFT_GAP - block.width
      if (!fits(side, at, block)) return undefined
      return { side, x: at, y: Math.max(under(side, at, block), last ? last.y + last.height + BRANCH_GAP : 0), row: undefined }
    }
    const fits = (side: 'left' | 'right', at: number, block: Block) =>
      side === 'left' ? at >= limits.left : at + block.width <= limits.right
    // The line runs above the whole row from the trunk, so the gap before the row must be free as well.
    const under = (side: 'left' | 'right', at: number, block: Block) => {
      const range = side === 'right' ? rightRange(first, at + block.width - first) : { from: at - COLUMN_GAP, to: trunk }
      return bottomUnder(taken, range, spine.height) + BRANCH_GAP
    }

    for (const block of blocks) {
      const places = [inRow('right', block), newRow('right', block)]
      if (blocks.length > 1) places.push(inRow('left', block), newRow('left', block))
      const best = places.filter((place) => place !== undefined).reduce((a, b) => (b.y < a.y ? b : a))
      put(block, best.x, best.y)
      own.push({ x: best.x, y: best.y, width: block.width, height: block.height })
      const edge = best.side === 'right' ? best.x + block.width : best.x
      if (best.row) Object.assign(best.row, { edge, height: Math.max(best.row.height, block.height) })
      else rows[best.side].push({ y: best.y, height: block.height, edge })
    }
    taken.push(...own, trunkBox(trunk, own))
  }

  for (const { x, blocks } of wide.reverse()) {
    const own: Box[] = []
    for (const block of blocks) {
      const at = x + BRANCH_INDENT
      const y = bottomUnder([...taken, ...own], rightRange(at, block.width), spine.height) + BRANCH_GAP
      put(block, at, y)
      own.push({ x: at, y, width: block.width, height: block.height })
    }
    taken.push(...own, trunkBox(trunkX({ x }), own))
  }
}

function trunkBox(x: number, own: readonly Box[]): Box {
  return { x, y: 0, width: 0, height: Math.max(...own.map((box) => box.y)) }
}

/** What a frame right of the trunk occupies: with its own line on the left and its neighbor's line on the right. */
function rightRange(x: number, width: number) {
  return { from: x - BRANCH_GUTTER - TRUNK_MARGIN, to: x + width + COLUMN_GAP }
}

/** The bottom of the lowest area that falls into the range. */
function bottomUnder(boxes: Iterable<Box>, range: { from: number; to: number }, start: number): number {
  let bottom = start
  for (const box of boxes) {
    if (box.x < range.to && box.x + box.width > range.from) bottom = Math.max(bottom, box.y + box.height)
  }
  return bottom
}

function addBlock(target: Pick<Block, 'frames' | 'nodes'>, block: Block, x: number, y: number): void {
  for (const kind of ['frames', 'nodes'] as const) {
    for (const [id, box] of block[kind]) target[kind].set(id, { ...box, x: box.x + x, y: box.y + y })
  }
}

function extent(boxes: Iterable<Box>): { width: number; height: number } {
  const list = [...boxes]
  return {
    width: Math.max(0, ...list.map((box) => box.x + box.width)),
    height: Math.max(0, ...list.map((box) => box.y + box.height)),
  }
}

/** Lays out a group of nodes with ELK. Coordinates start from the group's zero. */
async function layoutGroup(
  ids: string[],
  edges: FlowEdge[],
  sizes: Map<string, { width: number; height: number }>,
): Promise<Map<string, Box>> {
  const graph: ElkNode = {
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': 'RIGHT',
      'elk.padding': '[top=0,left=0,bottom=0,right=0]',
      'elk.layered.spacing.nodeNodeBetweenLayers': String(LAYER_GAP),
      'elk.spacing.nodeNode': String(NODE_GAP),
      // The agent's node order hints at what counts as the start and which transitions lead back.
      'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
      'elk.layered.cycleBreaking.strategy': 'MODEL_ORDER',
    },
    children: ids.map((id) => ({ id, ...sizes.get(id)! })),
    edges: groupLinks(ids, edges).map(([from, to], i) => ({ id: `l${i}`, sources: [from], targets: [to] })),
  }
  const result = await elk.layout(graph)
  return new Map(
    (result.children ?? []).map((child) => [
      child.id,
      { x: Math.round(child.x ?? 0), y: Math.round(child.y ?? 0), width: child.width!, height: child.height! },
    ]),
  )
}

/**
 * Links inside a group for the layout. If the path between two nodes goes through another branch, or there is no link
 * at all, an invisible one is added: otherwise ELK stacks unconnected pieces on top of each other.
 */
export function groupLinks(ids: string[], edges: FlowEdge[]): [string, string][] {
  const order = new Map(ids.map((id, i) => [id, i]))
  const next = new Map<string, string[]>()
  for (const edge of edges) next.set(edge.from, [...(next.get(edge.from) ?? []), edge.to])

  const links = new Map<string, [string, string]>()
  const add = (from: string, to: string) => {
    if (from !== to) links.set(`${from}\n${to}`, [from, to])
  }
  for (const id of ids) {
    const seen = new Set<string>()
    const queue = [...(next.get(id) ?? [])].map((to) => ({ to, direct: true }))
    for (let step = queue.shift(); step; step = queue.shift()) {
      if (order.has(step.to)) {
        if (step.direct || order.get(step.to)! > order.get(id)!) add(id, step.to)
        continue
      }
      if (seen.has(step.to)) continue
      seen.add(step.to)
      for (const to of next.get(step.to) ?? []) queue.push({ to, direct: false })
    }
  }

  const root = new Map(ids.map((id) => [id, id]))
  const find = (id: string): string => (root.get(id) === id ? id : find(root.get(id)!))
  for (const [from, to] of links.values()) root.set(find(from), find(to))
  for (let i = 1; i < ids.length; i++) {
    if (find(ids[i]!) === find(ids[0]!)) continue
    add(ids[i - 1]!, ids[i]!)
    root.set(find(ids[i]!), find(ids[0]!))
  }
  return [...links.values()]
}
