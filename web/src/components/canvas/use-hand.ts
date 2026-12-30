import { useEffect, useEffectEvent, useState } from 'react'
import { hotkeysOff } from '@/hooks/use-hotkey'

/**
 * Space held: the mouse moves the canvas, whatever is under it. Not React Flow's panActivationKeyCode: that one only turns
 * panning on, which is already on, can't get past nopan, and swallows Space on scrolling regions and tabs.
 * enabled: the canvas is in front, not the viewer.
 */
export function useHand(enabled: boolean): boolean {
  const [held, setHeld] = useState(false)

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.code !== 'Space' || event.metaKey || event.ctrlKey || event.altKey) return
    // Held keys repeat: the repeats must not press the button under focus or scroll anything either.
    if (held) return event.preventDefault()
    if (!enabled || event.defaultPrevented || event.repeat || !handTarget(event.target)) return
    event.preventDefault()
    setHeld(true)
  })

  const onKeyUp = useEffectEvent((event: KeyboardEvent) => {
    if (event.code !== 'Space' || !held) return
    // A button focused by a click activates on Space going up.
    event.preventDefault()
    setHeld(false)
  })

  useEffect(() => {
    const release = () => setHeld(false)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    // The key goes up in another window, and its keyup never comes here.
    window.addEventListener('blur', release)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', release)
    }
  }, [])

  return held && enabled
}

/** Keyboard focus keeps Space: it presses the focused button or scrolls the focused region. Focus left by a click doesn't. */
function handTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element) || target === document.body || target === document.documentElement) return true
  if (hotkeysOff(target) || target.closest('[role="dialog"]')) return false
  return !target.matches(':focus-visible')
}
