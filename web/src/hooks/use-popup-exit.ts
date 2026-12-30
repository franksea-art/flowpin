import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { exitFallbackMs, type spring } from '@/lib/springs'

interface PopupActions {
  unmount: () => void
  close: () => void
}

interface CloseDetails {
  cancel: () => void
  isCanceled: boolean
  preventUnmountOnClose: () => void
}

/**
 * Keeps a Base UI popup on the page while Motion finishes the exit: Base UI doesn't see that animation
 * and would remove the popup at once. details.cancel() keeps it open.
 */
export function usePopupExit<Details extends CloseDetails>(
  open: boolean,
  onOpenChange: (open: boolean, details: Details) => void,
  tier: (typeof spring)[keyof typeof spring],
) {
  const actionsRef = useRef<PopupActions>(null)
  const [rootOpen, setRootOpen] = useState(open)
  if (open && !rootOpen) setRootOpen(true)

  // Closing from outside, through open, never reaches onOpenChange: repeat it through close().
  useLayoutEffect(() => {
    if (open || !rootOpen) return
    if (actionsRef.current) actionsRef.current.close()
    else setRootOpen(false)
  }, [open, rootOpen])

  const finish = useCallback(() => actionsRef.current?.unmount(), [])

  // In a background tab the animation may never finish, and the popup would stay up.
  useEffect(() => {
    if (open) return
    const timer = setTimeout(finish, exitFallbackMs(tier))
    return () => clearTimeout(timer)
  }, [open, finish, tier])

  const change = (next: boolean, details: Details) => {
    if (next !== open) onOpenChange(next, details)
    if (next || details.isCanceled) return
    details.preventUnmountOnClose()
    setRootOpen(false)
  }

  return { actionsRef, rootOpen: open || rootOpen, change, finish }
}
