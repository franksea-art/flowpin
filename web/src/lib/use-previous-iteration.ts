import { useEffect, useState } from 'react'
import type { FlowSummary } from '@shared/api'
import type { Iteration } from '@shared/schema'
import { api, isShared } from './api'

/** Iterations are immutable: once read, one stays in memory until the page reloads. */
const loaded = new Map<string, Iteration>()

type PreviousIteration =
  | { status: 'loading'; number: number }
  | { status: 'ready'; number: number; iteration: Iteration }
  | { status: 'failed'; number: number; retry: () => void }

/** The number of the iteration before the shown one. A shared file has no earlier iterations. */
export function previousNumber(flow: FlowSummary | undefined, shown: Iteration | undefined): number | undefined {
  if (isShared || !flow || !shown) return undefined
  const earlier = flow.iterations.filter((n) => n < shown.iteration)
  return earlier.length > 0 ? Math.max(...earlier) : undefined
}

/**
 * The iteration before the shown one, for the before/after comparison. Fetched only when wanted,
 * and only once: after that it comes from memory.
 */
export function usePreviousIteration(
  flow: FlowSummary | undefined,
  shown: Iteration | undefined,
  wanted: boolean,
): PreviousIteration | undefined {
  const number = previousNumber(flow, shown)
  const flowId = flow?.flowId
  const key = flowId && number ? `${flowId}/${number}` : undefined
  const cached = key ? loaded.get(key) : undefined
  // The response goes into memory; this state only triggers a render and remembers a failure.
  const [result, setResult] = useState<{ key: string; failed: boolean }>()
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!wanted || !key || !flowId || !number || loaded.has(key)) return
    let stale = false
    // Coming back to the screen after a failure is a new attempt, and the old error doesn't stick to it.
    setResult((last) => (last?.key === key ? undefined : last))
    api.iteration(flowId, number).then(
      (iteration) => {
        loaded.set(key, iteration)
        if (!stale) setResult({ key, failed: false })
      },
      () => {
        if (!stale) setResult({ key, failed: true })
      },
    )
    return () => {
      stale = true
    }
  }, [wanted, key, flowId, number, attempt])

  if (!number || !key || (!wanted && !cached)) return undefined
  if (cached) return { status: 'ready', number, iteration: cached }
  if (result?.key === key && result.failed) {
    return {
      status: 'failed',
      number,
      retry: () => setAttempt((n) => n + 1),
    }
  }
  return { status: 'loading', number }
}
