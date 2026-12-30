import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { FlowInputSchema, type FlowEdge, type Iteration, type PlacedNode } from '../src/shared/schema.js'
import {
  backdropOf,
  backTo,
  canPlay,
  choicesFrom,
  currentStep,
  goBack,
  openFork,
  seenBefore,
  seenOf,
  startOf,
  startPass,
  take,
  upcoming,
  walked,
  type PlayPass,
} from '../web/src/components/play/play-path.js'

const node = (id: string, kind: PlacedNode['kind'] = 'screen'): PlacedNode => ({
  id,
  kind,
  title: id,
  change: 'new',
  x: 0,
  y: 0,
  width: 0,
  height: 0,
})

const edge = (from: string, to: string, tone?: FlowEdge['tone']): FlowEdge => ({ id: `${from}-${to}`, from, to, tone })

const flow = (nodes: (string | PlacedNode)[], edges: FlowEdge[]): Iteration => ({
  flowId: 'f',
  title: 'f',
  platform: 'web',
  iteration: 1,
  publishedAt: '2026-12-26T00:00:00Z',
  nodes: nodes.map((item) => (typeof item === 'string' ? node(item) : item)),
  edges,
  branches: [],
  removed: [],
})

const start = (iteration: Iteration, from?: string) => startOf(iteration, iteration.nodes, from)

/** Takes the transitions one by one, each must be offered where the pass stands. */
function walk(iteration: Iteration, from: string, ...ids: string[]): PlayPass {
  return ids.reduce(
    (pass, id) => {
      const choice = choicesFrom(iteration, currentStep(pass).nodeId).find((item) => item.edge.id === id)
      if (!choice) throw new Error(`${id} is not offered on ${currentStep(pass).nodeId}`)
      return take(pass, choice.edge)
    },
    startPass('f', 1, from),
  )
}

const path = (pass: PlayPass) => pass.steps.map((step) => step.nodeId)

describe('where a pass starts', () => {
  it('the first node in screen order that nothing leads into', () => {
    const iteration = flow(['b', 'a', 'c'], [edge('a', 'b'), edge('c', 'b')])
    expect(start(iteration)).toBe('a')
    expect(startOf(iteration, [...iteration.nodes].reverse())).toBe('c')
  })

  it('a node with no transitions at all is not the start', () => {
    expect(start(flow(['lonely', 'a', 'b'], [edge('a', 'b')]))).toBe('a')
  })

  it('a loop with no beginning: the first screen that leads somewhere, not a decision before it', () => {
    const iteration = flow(
      [node('question', 'decision'), 'home', 'list'],
      [edge('question', 'home'), edge('home', 'list'), edge('list', 'question')],
    )
    expect(start(iteration)).toBe('home')
  })

  it('a loop without screens still starts somewhere', () => {
    const iteration = flow([node('a', 'note'), node('b', 'external')], [edge('a', 'b'), edge('b', 'a')])
    expect(start(iteration)).toBe('a')
  })

  it('"from here" works for any node, even a dead end', () => {
    const iteration = flow(['a', 'b'], [edge('a', 'b')])
    expect(start(iteration, 'b')).toBe('b')
  })

  it('an unknown id falls back to the start of the flow', () => {
    expect(start(flow(['a', 'b'], [edge('a', 'b')]), 'gone')).toBe('a')
  })

  it('a flow without transitions cannot be played', () => {
    const iteration = flow(['a', 'b'], [])
    expect(canPlay(iteration)).toBe(false)
    expect(start(iteration)).toBeUndefined()
  })

  it('transitions into or out of removed nodes do not make a flow playable', () => {
    expect(canPlay(flow(['a'], [edge('a', 'gone'), edge('gone', 'a')]))).toBe(false)
    expect(canPlay(flow(['a', 'b'], [edge('a', 'b')]))).toBe(true)
  })
})

describe('choices', () => {
  it('a transition into a removed node is not offered', () => {
    const iteration = flow(['a', 'b'], [edge('a', 'gone'), edge('a', 'b')])
    expect(choicesFrom(iteration, 'a').map((choice) => choice.to.id)).toEqual(['b'])
  })

  it('errors come last, the rest keep the agent’s order', () => {
    const iteration = flow(
      ['a', 'e1', 'z', 'e2', 'b'],
      [edge('a', 'e1', 'error'), edge('a', 'z'), edge('a', 'e2', 'error'), edge('a', 'b', 'neutral')],
    )
    expect(choicesFrom(iteration, 'a').map((choice) => choice.to.id)).toEqual(['z', 'b', 'e1', 'e2'])
    expect(iteration.edges.map((item) => item.to)).toEqual(['e1', 'z', 'e2', 'b'])
  })

  it('upcoming looks through a decision to the screens behind it', () => {
    const iteration = flow(
      ['a', node('q', 'decision'), 'yes', 'no', 'direct', 'later'],
      [edge('a', 'q'), edge('a', 'direct'), edge('q', 'yes'), edge('q', 'no'), edge('yes', 'later')],
    )
    expect(upcoming(iteration, 'a').map((item) => item.id)).toEqual(['yes', 'no', 'direct'])
    expect(upcoming(iteration, 'later')).toEqual([])
  })
})

describe('moving along the path', () => {
  const iteration = flow(['a', 'b', 'c', 'd'], [edge('a', 'b'), edge('b', 'c'), edge('c', 'a'), edge('a', 'd')])

  it('a step records the transition that led there', () => {
    const pass = walk(iteration, 'a', 'a-b')
    expect(pass.steps).toEqual([{ nodeId: 'a' }, { nodeId: 'b', via: 'a-b' }])
    expect([...pass.tried]).toEqual(['a-b'])
  })

  it('back follows the path walked, not the list of screens, and keeps what was tried', () => {
    const looped = walk(iteration, 'a', 'a-b', 'b-c', 'c-a', 'a-d')
    const back = goBack(goBack(looped))
    expect(path(back)).toEqual(['a', 'b', 'c'])
    expect([...back.tried]).toEqual(['a-b', 'b-c', 'c-a', 'a-d'])
    expect(path(backTo(looped, 1))).toEqual(['a', 'b'])
  })

  it('the first step always stays', () => {
    const pass = walk(iteration, 'a', 'a-b', 'b-c')
    expect(path(backTo(pass, -5))).toEqual(['a'])
    expect(path(goBack(goBack(goBack(goBack(pass)))))).toEqual(['a'])
  })

  it('going past the end changes nothing', () => {
    const pass = walk(iteration, 'a', 'a-b')
    expect(backTo(pass, 1)).toBe(pass)
    expect(backTo(pass, 99)).toBe(pass)
  })

  it('a step leaves the earlier pass untouched', () => {
    const pass = startPass('f', 1, 'a')
    take(pass, iteration.edges[0]!)
    expect(path(pass)).toEqual(['a'])
    expect(pass.tried.size).toBe(0)
  })

  it('knows when the path loops back to a screen it has been on', () => {
    expect(seenBefore(startPass('f', 1, 'a'))).toBe(false)
    expect(seenBefore(walk(iteration, 'a', 'a-b', 'b-c'))).toBe(false)
    const looped = walk(iteration, 'a', 'a-b', 'b-c', 'c-a')
    expect(seenBefore(looped)).toBe(true)
    // Going back off the loop: the screen is on the path for the first time again.
    expect(seenBefore(goBack(looped))).toBe(false)
  })

  it('walked keeps the screens and transitions left behind by going back', () => {
    const pass = goBack(goBack(walk(iteration, 'a', 'a-b', 'b-c')))
    const result = walked(pass, iteration)
    expect([...result.nodes].sort()).toEqual(['a', 'b', 'c'])
    expect([...result.edges].sort()).toEqual(['a-b', 'b-c'])
  })
})

describe('the fork to go back to', () => {
  const iteration = flow(
    ['a', 'b', 'c', 'x', 'y'],
    [edge('a', 'b'), edge('a', 'x'), edge('b', 'c'), edge('b', 'y')],
  )

  it('is the last one on the path with a way not tried', () => {
    expect(openFork(walk(iteration, 'a', 'a-b', 'b-c'), iteration)).toBe(1)
  })

  it('moves up when the nearer fork is used up, and disappears when everything was tried', () => {
    const second = walk(iteration, 'a', 'a-b', 'b-c')
    const afterY = take(goBack(second), iteration.edges[3]!)
    expect(openFork(afterY, iteration)).toBe(0)
    const afterX = take(backTo(afterY, 0), iteration.edges[1]!)
    expect(openFork(afterX, iteration)).toBeUndefined()
  })

  it('a single way on is not a fork', () => {
    const line = flow(['a', 'b'], [edge('a', 'b')])
    expect(openFork(startPass('f', 1, 'a'), line)).toBeUndefined()
  })

  it('a loop does not keep offering a fork that is used up', () => {
    const loop = flow(['a', 'b', 'c'], [edge('a', 'b'), edge('b', 'a'), edge('a', 'c')])
    expect(openFork(walk(loop, 'a', 'a-b', 'b-a'), loop)).toBe(2)
    expect(openFork(walk(loop, 'a', 'a-b', 'b-a', 'a-c'), loop)).toBeUndefined()
  })
})

describe('the screen behind a decision', () => {
  const iteration = flow(
    ['a', 'b', node('q1', 'decision'), node('q2', 'decision')],
    [edge('a', 'b'), edge('b', 'q1'), edge('q1', 'q2')],
  )

  it('a decision after a decision still shows the last real screen', () => {
    expect(backdropOf(walk(iteration, 'a', 'a-b', 'b-q1', 'q1-q2'), iteration)?.id).toBe('b')
  })

  it('a pass that starts on a decision has nothing behind it', () => {
    expect(backdropOf(startPass('f', 1, 'q1'), iteration)).toBeUndefined()
    expect(backdropOf(walk(iteration, 'q1', 'q1-q2'), iteration)).toBeUndefined()
  })
})

describe('how much of the flow a pass has seen', () => {
  it('a line: every screen the pass went through, of all of them', () => {
    const line = flow(['a', 'b', 'c'], [edge('a', 'b'), edge('b', 'c')])
    expect(seenOf(startPass('f', 1, 'a'), line)).toEqual({ seen: 1, total: 3 })
    expect(seenOf(walk(line, 'a', 'a-b', 'b-c'), line)).toEqual({ seen: 3, total: 3 })
  })

  it('a screen stays seen after going back from it to try the other way', () => {
    const fork = flow(['a', 'b', 'c'], [edge('a', 'b'), edge('a', 'c')])
    const back = goBack(walk(fork, 'a', 'a-b'))
    expect(seenOf(back, fork)).toEqual({ seen: 2, total: 3 })
    expect(seenOf(take(back, fork.edges[1]!), fork)).toEqual({ seen: 3, total: 3 })
  })

  it('a decision is not a screen, but the screens behind it count', () => {
    const iteration = flow(['a', node('q', 'decision'), 'yes', 'no'], [edge('a', 'q'), edge('q', 'yes'), edge('q', 'no')])
    expect(seenOf(walk(iteration, 'a', 'a-q'), iteration)).toEqual({ seen: 1, total: 3 })
    expect(seenOf(walk(iteration, 'a', 'a-q', 'q-yes'), iteration)).toEqual({ seen: 2, total: 3 })
  })

  it('a loop ends, and its screens count once', () => {
    const loop = flow(['a', 'b', 'c'], [edge('a', 'b'), edge('b', 'c'), edge('c', 'a')])
    expect(seenOf(walk(loop, 'a', 'a-b', 'b-c', 'c-a', 'a-b'), loop)).toEqual({ seen: 3, total: 3 })
  })

  it('a pass from the middle counts only what can be reached from there', () => {
    const iteration = flow(['a', 'b', 'c', 'other'], [edge('a', 'b'), edge('b', 'c'), edge('a', 'other')])
    expect(seenOf(startPass('f', 1, 'b'), iteration)).toEqual({ seen: 1, total: 2 })
  })

  it('a transition into a removed node adds nothing', () => {
    const iteration = flow(['a', 'b'], [edge('a', 'b'), edge('a', 'gone'), edge('gone', 'a')])
    expect(seenOf(walk(iteration, 'a', 'a-b'), iteration)).toEqual({ seen: 2, total: 2 })
  })

  it('a flow without screens has nothing to count', () => {
    const iteration = flow([node('q', 'decision'), node('r', 'decision')], [edge('q', 'r')])
    expect(seenOf(walk(iteration, 'q', 'q-r'), iteration)).toEqual({ seen: 0, total: 0 })
    expect(seenOf(startPass('f', 1, 'gone'), flow([], []))).toEqual({ seen: 0, total: 0 })
  })
})

describe('the demo flow', () => {
  const input = FlowInputSchema.parse(JSON.parse(readFileSync(new URL('../examples/demo/flow.json', import.meta.url), 'utf8')))
  const iteration = flow(
    input.nodes.map((item) => node(item.id, item.kind)),
    input.edges,
  )

  it('every node can be reached from the start', () => {
    expect(canPlay(iteration)).toBe(true)
    const first = start(iteration)!
    expect(first).toBe('welcome')
    const reached = new Set([first])
    // A Set visits what is added while it is being iterated.
    for (const id of reached) for (const { to } of choicesFrom(iteration, id)) reached.add(to.id)
    expect([...reached].sort()).toEqual(iteration.nodes.map((item) => item.id).sort())
  })

  it('every hotspot is x, y, w, h in percent and stays inside the screen', () => {
    const hotspots = input.edges.flatMap((item) => (item.hotspot ? [{ id: item.id, box: item.hotspot }] : []))
    expect(hotspots.length).toBeGreaterThan(0)
    for (const { id, box } of hotspots) {
      expect(box, id).toHaveLength(4)
      const [x, y, w, h] = box as [number, number, number, number]
      for (const value of box) expect(value >= 0 && value <= 100, `${id}: ${value}`).toBe(true)
      expect(w > 0 && h > 0, `${id} has a size`).toBe(true)
      expect(x + w, `${id} right edge`).toBeLessThanOrEqual(100)
      expect(y + h, `${id} bottom edge`).toBeLessThanOrEqual(100)
    }
  })
})
