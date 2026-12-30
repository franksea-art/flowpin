import { useEffect, useEffectEvent } from 'react'
import { SHORTCUTS } from '@/lib/shortcuts'
import { useCanvasUi } from './use-canvas-ui'
import { useHotkey } from './use-hotkey'

/** Outside comment mode the screenshot button is hidden or goes away: focus moves from it to the same screen's title. */
export function moveFocusToTitle(): void {
  const surface = document.activeElement?.closest('[data-screen-surface]')
  const screen = surface?.closest('.react-flow__node, [role="dialog"]')
  screen?.querySelector<HTMLElement>('[data-card-header]')?.focus()
}

/** C toggles comment mode. Esc turns it off, and after that closes the panel over the canvas. */
export function useCommentHotkeys(): void {
  const { canvas, panels, commentMode, setCommentMode } = useCanvasUi()

  useHotkey(SHORTCUTS.commentMode.keys, (event) => {
    if (!canvas.canComment) return
    event.preventDefault()
    if (commentMode) leaveCommentMode()
    else setCommentMode(true)
  })

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.key !== 'Escape') return
    if (commentMode) leaveCommentMode()
    // Don't close the panel from a text field: the typed text would drop out of sight.
    else if (!(event.target instanceof Element && event.target.closest('input, textarea'))) panels.closeOverlay()
  })

  function leaveCommentMode() {
    moveFocusToTitle()
    setCommentMode(false)
  }

  useEffect(() => {
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
