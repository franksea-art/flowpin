import type { FlowEdge, Iteration, PlacedNode } from '@shared/schema'

/** One stop on the way: a node, and the transition that led there. The first stop has none. */
interface PlayStep {
  nodeId: string
  via?: string
}

/** A walk through one iteration of a flow, the way the app's user would go. */
export interface PlayPass {
  flowId: string
  iteration: number
  /** Never empty: the first step is where the pass started. */
  steps: readonly PlayStep[]
  /** Every transition taken in this pass, kept after going back: a fork knows what is left to try. */
  tried: ReadonlySet<string>
}

/** What a pass went through, back steps included. */
export interface Walked {
  nodes: ReadonlySet<string>
  edges: ReadonlySet<string>
}

export interface Choice {
  edge: FlowEdge
  to: PlacedNode
}

/** Transitions between nodes that exist: one into a removed node leads nowhere. */
function playableEdges(iteration: Iteration): FlowEdge[] {
  const ids = new Set(iteration.nodes.map((node) => node.id))
  return iteration.edges.filter((edge) => ids.has(edge.from) && ids.has(edge.to))
}

export function canPlay(iteration: Iteration): boolean {
  return playableEdges(iteration).length > 0
}

/**
 * Where a pass starts: the node asked for, or the start of the flow. That is a node nothing leads into, first in screen order.
 * A flow that loops back to its start has none: then the first screen that leads somewhere.
 */
export function startOf(iteration: Iteration, order: readonly PlacedNode[], from?: string): string | undefined {
  if (from !== undefined && iteration.nodes.some((node) => node.id === from)) return from
  const edges = playableEdges(iteration)
  const entered = new Set(edges.map((edge) => edge.to))
  const leaves = new Set(edges.map((edge) => edge.from))
  const start =
    order.find((node) => leaves.has(node.id) && !entered.has(node.id)) ??
    order.find((node) => leaves.has(node.id) && node.kind === 'screen') ??
    order.find((node) => leaves.has(node.id))
  return start?.id
}

/** Where you can go from a node, in the agent's order. Errors come last: they are the exceptions to the way. */
export function choicesFrom(iteration: Iteration, nodeId: string): Choice[] {
  const byId = new Map(iteration.nodes.map((node) => [node.id, node]))
  return playableEdges(iteration)
    .filter((edge) => edge.from === nodeId)
    .sort((a, b) => Number(a.tone === 'error') - Number(b.tone === 'error'))
    .flatMap((edge) => {
      const to = byId.get(edge.to)
      return to ? [{ edge, to }] : []
    })
}

/** The screens a step may lead to, past a decision too: they load ahead, so the next step shows at once. */
export function upcoming(iteration: Iteration, nodeId: string): PlacedNode[] {
  return choicesFrom(iteration, nodeId).flatMap(({ to }) =>
    to.kind === 'decision' ? choicesFrom(iteration, to.id).map((choice) => choice.to) : [to],
  )
}

export function startPass(flowId: string, iteration: number, nodeId: string): PlayPass {
  return { flowId, iteration, steps: [{ nodeId }], tried: new Set() }
}

export function currentStep(pass: PlayPass): PlayStep {
  return pass.steps[pass.steps.length - 1] ?? { nodeId: '' }
}

export function take(pass: PlayPass, edge: FlowEdge): PlayPass {
  return {
    ...pass,
    steps: [...pass.steps, { nodeId: edge.to, via: edge.id }],
    tried: new Set([...pass.tried, edge.id]),
  }
}

/** Back to an earlier step of the path, not to the previous screen in the list. The first step stays. */
export function backTo(pass: PlayPass, index: number): PlayPass {
  const last = Math.max(0, Math.min(index, pass.steps.length - 1))
  return last === pass.steps.length - 1 ? pass : { ...pass, steps: pass.steps.slice(0, last + 1) }
}

export function goBack(pass: PlayPass): PlayPass {
  return backTo(pass, pass.steps.length - 2)
}

/** The last fork on the path with a way not tried yet: at the end of a path, that's where to go on exploring. */
export function openFork(pass: PlayPass, iteration: Iteration): number | undefined {
  for (let index = pass.steps.length - 1; index >= 0; index--) {
    const step = pass.steps[index]
    const choices = step ? choicesFrom(iteration, step.nodeId) : []
    if (choices.length > 1 && choices.some(({ edge }) => !pass.tried.has(edge.id))) return index
  }
  return undefined
}

/** The screen a decision shows behind its question: the last stop before it that isn't a decision itself. */
export function backdropOf(pass: PlayPass, iteration: Iteration): PlacedNode | undefined {
  const byId = new Map(iteration.nodes.map((node) => [node.id, node]))
  for (let index = pass.steps.length - 2; index >= 0; index--) {
    const node = byId.get(pass.steps[index]?.nodeId ?? '')
    if (node && node.kind !== 'decision') return node
  }
  return undefined
}

/** The path has been on this node before: the flow loops back here. */
export function seenBefore(pass: PlayPass): boolean {
  const { nodeId } = currentStep(pass)
  return pass.steps.slice(0, -1).some((step) => step.nodeId === nodeId)
}

/**
 * How much of the flow a pass has looked at: the screens it went through, steps taken back included, of the screens
 * it can reach from where it started. A decision is a question between screens, not one of them.
 */
export function seenOf(pass: PlayPass, iteration: Iteration): { seen: number; total: number } {
  const byId = new Map(iteration.nodes.map((node) => [node.id, node]))
  const next = new Map<string, string[]>()
  for (const edge of playableEdges(iteration)) {
    const targets = next.get(edge.from)
    if (targets) targets.push(edge.to)
    else next.set(edge.from, [edge.to])
  }
  const start = pass.steps[0]?.nodeId
  const reach = new Set<string>(start === undefined ? [] : [start])
  // A Set visits what is added to it while it's walked: this goes on until nothing new is reachable.
  for (const id of reach) for (const to of next.get(id) ?? []) reach.add(to)

  const went = walked(pass, iteration).nodes
  const screens = [...reach].filter((id) => {
    const node = byId.get(id)
    return node !== undefined && node.kind !== 'decision'
  })
  return { seen: screens.filter((id) => went.has(id)).length, total: screens.length }
}

export function walked(pass: PlayPass, iteration: Iteration): Walked {
  const targets = new Map(iteration.edges.map((edge) => [edge.id, edge.to]))
  const nodes = new Set(pass.steps.map((step) => step.nodeId))
  for (const edgeId of pass.tried) {
    const to = targets.get(edgeId)
    if (to !== undefined) nodes.add(to)
  }
  return { nodes, edges: new Set(pass.tried) }
}
