import { describe, expect, it } from 'vitest'
import { cropRegion, textExcerpt } from '../src/server/crops.js'
import { groupLinks, layoutFlow, type UnplacedNode } from '../src/server/layout.js'
import { trunkX } from '../src/shared/layout.js'
import { commentsOnIteration } from '../src/shared/pins.js'
import { NewCommentSchema, type Comment, type FlowBranch, type FlowEdge, type PlacedBranch, type PlacedNode } from '../src/shared/schema.js'

const screen = (id: string): UnplacedNode => ({
  id,
  kind: 'screen',
  title: id,
  change: 'new',
  asset: { file: `${'a'.repeat(64)}.png`, sha256: 'a'.repeat(64), width: 390, height: 844 },
})
const edge = (from: string, to: string): FlowEdge => ({ id: `${from}-${to}`, from, to })
const branch = (id: string, from: string, nodes: string[]): FlowBranch => ({ id, from, title: id, nodes })

type Box = Pick<PlacedNode, 'x' | 'y' | 'width' | 'height'>

function overlap(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
}

/** A main path of six screens and chained branches: [screen, number of screens in the branch]. */
async function layoutBranches(list: [string, number][]) {
  const spine = ['s1', 's2', 's3', 's4', 's5', 's6']
  const branches = list.map(([from, size], i) => branch(`b${i}`, from, Array.from({ length: size }, (_, j) => `b${i}-${j}`)))
  const chain = (ids: string[]) => ids.slice(1).map((id, i) => edge(ids[i]!, id))
  return layoutFlow(
    [...spine, ...branches.flatMap((item) => item.nodes)].map(screen),
    [...chain(spine), ...branches.flatMap((item) => [edge(item.from, item.nodes[0]!), ...chain(item.nodes)])],
    branches,
  )
}

/** Frames don't overlap each other, the main path or the trunks that carry lines to them. */
function expectClear({ nodes, branches }: Awaited<ReturnType<typeof layoutFlow>>) {
  const at = new Map(nodes.map((node) => [node.id, node]))
  const spine = nodes.filter((node) => !node.branchId)
  const trunks = new Map<string, Box>()
  for (const item of branches) {
    const from = at.get(item.from)!
    // A trunk may run inside its own frame: only the part below it counts.
    const own = branches.find((box) => box.id === from.branchId) ?? from
    const y = own.y + own.height
    const height = Math.max(trunks.get(item.from)?.height ?? 0, item.y - y)
    trunks.set(item.from, { x: trunkX(from), y, width: 0, height })
  }
  for (const [i, a] of branches.entries()) {
    for (const b of [...branches.slice(i + 1), ...spine]) expect(overlap(a, b), `${a.id} and ${b.id}`).toBe(false)
    for (const [id, trunk] of trunks) expect(overlap(a, trunk), `${a.id} and trunk ${id}`).toBe(false)
  }
}

const heightOf = (boxes: PlacedBranch[]) =>
  Math.max(...boxes.map((box) => box.y + box.height)) - Math.min(...boxes.map((box) => box.y))

describe('layout', () => {
  it("main path goes left to right, branches go below, screens don't overlap", async () => {
    const ids = ['a', 'b', 'c', 'd', 'b-err1', 'b-err2', 'c-err', 'deep']
    const { nodes, branches } = await layoutFlow(
      ids.map(screen),
      [edge('a', 'b'), edge('b', 'c'), edge('c', 'd'), edge('b', 'b-err1'), edge('b', 'b-err2'), edge('b-err1', 'b'), edge('c', 'c-err'), edge('c-err', 'deep')],
      [branch('b-errors', 'b', ['b-err1', 'b-err2']), branch('c-errors', 'c', ['c-err']), branch('nested', 'c-err', ['deep'])],
    )
    const at = Object.fromEntries(nodes.map((node) => [node.id, node]))
    expect(at.a!.x).toBeLessThan(at.b!.x)
    expect(at.b!.x).toBeLessThan(at.c!.x)
    expect(at.c!.x).toBeLessThan(at.d!.x)
    for (const item of branches) {
      const from = at[item.from]!
      expect(item.y).toBeGreaterThan(from.y + from.height)
      expect(item.x).toBeGreaterThan(from.x)
      for (const id of item.nodes) {
        expect(at[id]!.x).toBeGreaterThanOrEqual(item.x)
        expect(at[id]!.y + at[id]!.height).toBeLessThanOrEqual(item.y + item.height)
      }
    }
    for (const [i, a] of nodes.entries()) for (const b of nodes.slice(i + 1)) expect(overlap(a, b), `${a.id} and ${b.id}`).toBe(false)
    expectClear({ nodes, branches })
  })

  it('branches of branches sit below their frames and touch nothing', async () => {
    const { nodes, branches } = await layoutFlow(
      ['a', 'b', 'c', 'b1', 'b2', 'c1', 'b1x', 'b2x', 'b2y', 'c1x', 'deep'].map(screen),
      [edge('a', 'b'), edge('b', 'c'), edge('b', 'b1'), edge('b1', 'b2'), edge('c', 'c1'), edge('b1', 'b1x'), edge('b2', 'b2x'), edge('b2x', 'b2y'), edge('c1', 'c1x'), edge('b2x', 'deep')],
      [
        branch('one', 'b', ['b1', 'b2']),
        branch('two', 'c', ['c1']),
        branch('one-1', 'b1', ['b1x']),
        branch('one-2', 'b2', ['b2x', 'b2y']),
        branch('two-1', 'c1', ['c1x']),
        branch('one-2-1', 'b2x', ['deep']),
      ],
    )
    expect(branches).toHaveLength(6)
    expectClear({ nodes, branches })
  })

  it.each(['s1', 's6'])('five branches of screen %s form rows, not a column', async (from) => {
    const placed = await layoutBranches([3, 2, 4, 2, 3].map((size) => [from, size]))
    expectClear(placed)
    const column = placed.branches.reduce((sum, box) => sum + box.height, 0)
    expect(heightOf(placed.branches)).toBeLessThan(column * 0.8)
    expect(Math.min(...placed.branches.map((box) => box.x))).toBeGreaterThanOrEqual(0)
  })

  it("a frame wider than the gap to the next trunk goes below the neighbor's branches", async () => {
    const placed = await layoutBranches([['s2', 4], ['s3', 2], ['s3', 3], ['s6', 3], ['s6', 3], ['s6', 2]])
    expectClear(placed)
    const [wide, ...others] = placed.branches
    for (const box of others.slice(0, 2)) expect(wide!.y).toBeGreaterThan(box.y + box.height)
  })

  it('links the main path even if it runs through a branch or is broken', () => {
    expect(groupLinks(['a', 'c', 'x'], [edge('a', 'b'), edge('b', 'c')])).toEqual([
      ['a', 'c'],
      ['c', 'x'],
    ])
  })

  it("branches hanging on each other in a circle don't loop forever", async () => {
    const { nodes, branches } = await layoutFlow(
      ['a', 'b', 'c'].map(screen),
      [],
      [branch('one', 'c', ['b']), branch('two', 'b', ['c'])],
    )
    expect(branches).toHaveLength(2)
    expect(overlap(branches[0]!, branches[1]!)).toBe(false)
    for (const item of branches) {
      expect(overlap(item, nodes.find((node) => node.id === 'a')!), item.id).toBe(false)
    }
  })
})

describe('crop around a pin', () => {
  it('stays inside the image at the screen edge, with the marker on the pin', () => {
    expect(cropRegion(1000, 2000, 0, 100)).toEqual({ left: 0, top: 1300, width: 875, height: 700, markerX: 0, markerY: 700 })
    const small = cropRegion(100, 50, 50, 50)
    expect(small).toMatchObject({ left: 0, top: 0, width: 100, height: 50 })
  })

  it('of a small area is the same as of a pin; a larger area fits whole, with a margin, inside the image', () => {
    const around = (x: number, y: number, w: number, h: number) => cropRegion(1000, 2000, x + w / 2, y + h / 2, { w, h })
    expect(around(45, 47.5, 10, 5)).toEqual(cropRegion(1000, 2000, 50, 50))
    // The area is 400×1000 px, the crop grows to 1.3 of its height.
    expect(around(30, 25, 40, 50)).toMatchObject({ top: 350, width: 875, height: 1300 })
    expect(around(5, 10, 90, 80)).toMatchObject({ left: 0, top: 0, width: 1000, height: 2000 })
    expect(around(60, 50, 40, 50)).toMatchObject({ left: 125, top: 700, width: 875, height: 1300 })
  })

  it('for text, marks the line under the pin', () => {
    expect(textExcerpt('1\n2\n3\n4', 60)).toBe('  1\n  2\n> 3\n  4')
  })
})

describe('pins across iterations', () => {
  const comment = (patch: Partial<Comment>): Comment => ({
    id: 'c_1',
    flowId: 'f',
    iteration: 1,
    target: { type: 'node', nodeId: 'a' },
    kind: 'change',
    status: 'open',
    thread: [{ author: 'human', at: '2026-12-15T10:00:00Z', text: 'x' }],
    context: {},
    ...patch,
  })
  const on = (iteration: number) => ({ iteration, nodes: [{ id: 'a' }] as PlacedNode[] })

  it("a resolved one shows up to the iteration that resolved it, a future one doesn't show", () => {
    const resolved = comment({ status: 'resolved', resolvedInIteration: 2 })
    expect(commentsOnIteration([resolved], on(2)).placed).toHaveLength(1)
    expect(commentsOnIteration([resolved], on(3)).placed).toHaveLength(0)
    expect(commentsOnIteration([comment({ iteration: 3 })], on(2)).placed).toHaveLength(0)
  })
})

describe('an area comment', () => {
  const accepts = (area: { x: number; y: number; w: number; h: number }) =>
    NewCommentSchema.safeParse({ iteration: 1, text: 'x', target: { type: 'area', nodeId: 'a', ...area } }).success

  it('has a size and stays on the image, give or take rounding', () => {
    expect(accepts({ x: 50, y: 0, w: 50.005, h: 100 })).toBe(true)
    expect(accepts({ x: 10, y: 10, w: 0, h: 10 })).toBe(false)
    expect(accepts({ x: 10, y: 10, w: 10, h: 0 })).toBe(false)
    expect(accepts({ x: 60, y: 0, w: 40.02, h: 10 })).toBe(false)
    expect(accepts({ x: 0, y: 95, w: 10, h: 6 })).toBe(false)
  })
})
