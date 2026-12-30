import { useCallback, useEffect, useRef, useState } from 'react'
import { useCanvasUi } from './use-canvas-ui'

export interface Action {
  pending: boolean
  error?: string
  /** true means it worked. On failure the error stays in error, and typed text shouldn't be touched. */
  run: (action: () => Promise<unknown>) => Promise<boolean>
}

/** errors: next to the form goes to error; with no room nearby, to a notice over the canvas. */
export function useAction(errors: 'inline' | 'notice' = 'inline'): Action {
  const { report } = useCanvasUi()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string>()
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const run = useCallback<Action['run']>(
    async (action) => {
      setPending(true)
      setError(undefined)
      if (errors === 'notice') report(undefined)
      try {
        await action()
        return true
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : String(cause)
        if (mounted.current && errors === 'inline') setError(message)
        else report(message)
        return false
      } finally {
        if (mounted.current) setPending(false)
      }
    },
    [report, errors],
  )

  return { pending, error, run }
}
