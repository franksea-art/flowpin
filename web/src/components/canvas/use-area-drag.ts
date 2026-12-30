import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import type { Region } from '@/components/comments/comment-info'
import type { Point } from './edge-route'

/** The canvas pan's slack (paneDragThreshold): a hand that shakes on a click still places a pin. */
const DRAG_FROM = 4

interface Press {
  pointerId: number
  clientX: number
  clientY: number
  from: Point
  dragging: boolean
  stop: () => void
}

interface AreaDragOptions {
  /** Comment mode, and the image is there. */
  enabled: boolean
  /** A finger draws too. In the viewer it scrolls the screenshot instead. */
  touch: boolean
  /** The pointer in % of the image, held inside it. */
  pointAt: (event: { clientX: number; clientY: number }) => Point
  onArea: (area: Region) => void
}

/**
 * Press and drag on the screenshot to frame an area; a click stays a pin.
 * The canvas doesn't pan from such a press. A mouse press is canceled before it turns into the mousedown React Flow pans on.
 * A single touch is kept from it below; a second finger gets through, the canvas pinches, and the area is dropped.
 */
export function useAreaDrag({ enabled, touch, pointAt, onArea }: AreaDragOptions) {
  const surface = useRef<HTMLButtonElement>(null)
  const press = useRef<Press>(undefined)
  // The click that ends a drag would place a pin on top of the area.
  const swallow = useRef(false)
  const [frame, setFrame] = useState<Region>()

  const end = () => {
    const current = press.current
    if (!current) return
    press.current = undefined
    current.stop()
    if (current.dragging) swallow.current = true
    setFrame(undefined)
    const button = surface.current
    if (button?.hasPointerCapture(current.pointerId)) button.releasePointerCapture(current.pointerId)
  }

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    swallow.current = false
    // Only the main button: the right one opens the screen menu, and Ctrl+click is the right click on a Mac.
    if (!enabled || press.current || !event.isPrimary || event.button !== 0 || event.ctrlKey) return
    if (event.pointerType === 'touch' && !touch) return
    if (event.pointerType !== 'touch') event.preventDefault()
    const button = event.currentTarget
    // After a canceled press the browser may leave focus where it was, and the form returns focus there on closing.
    button.focus({ preventScroll: true })
    button.setPointerCapture(event.pointerId)

    const onKeyDown = (key: KeyboardEvent) => {
      if (key.key !== 'Escape' || !press.current?.dragging) return
      // Ahead of everyone: the same Esc would leave comment mode or close the viewer.
      key.preventDefault()
      key.stopPropagation()
      end()
    }
    const onTouchStart = (next: TouchEvent) => {
      if (next.touches.length > 1) end()
    }
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('touchstart', onTouchStart, true)
    press.current = {
      pointerId: event.pointerId,
      clientX: event.clientX,
      clientY: event.clientY,
      from: pointAt(event),
      dragging: false,
      stop: () => {
        window.removeEventListener('keydown', onKeyDown, true)
        window.removeEventListener('touchstart', onTouchStart, true)
      },
    }
  }

  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const current = press.current
    if (!current || event.pointerId !== current.pointerId) return
    if (!current.dragging && Math.hypot(event.clientX - current.clientX, event.clientY - current.clientY) <= DRAG_FROM) {
      return
    }
    current.dragging = true
    setFrame(between(current.from, pointAt(event)))
  }

  const onPointerUp = (event: PointerEvent<HTMLButtonElement>) => {
    const current = press.current
    if (!current || event.pointerId !== current.pointerId) return
    const area = current.dragging ? between(current.from, pointAt(event)) : undefined
    end()
    if (enabled && area && area.w > 0 && area.h > 0) onArea(area)
  }

  const drawsByTouch = enabled && touch
  useEffect(() => {
    const button = surface.current
    if (!drawsByTouch || !button) return
    // React Flow reads every finger on the screen from the next touchstart, so a second finger still pinches.
    const keep = (event: TouchEvent) => {
      if (event.touches.length === 1) event.stopPropagation()
    }
    button.addEventListener('touchstart', keep, { passive: true })
    return () => button.removeEventListener('touchstart', keep)
  }, [drawsByTouch])

  useEffect(() => () => press.current?.stop(), [])

  return {
    surface,
    frame: enabled ? frame : undefined,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel: end,
      onLostPointerCapture: end,
    },
    /** True for the click that ends a drag: it must not place a pin. The keyboard's click has no drag behind it. */
    swallowClick: (event: MouseEvent) => {
      if (!swallow.current || event.detail === 0) return false
      swallow.current = false
      return true
    },
  }
}

function between(a: Point, b: Point): Region {
  const x = Math.min(a.x, b.x)
  const y = Math.min(a.y, b.y)
  return { x, y, w: round(Math.max(a.x, b.x) - x), h: round(Math.max(a.y, b.y) - y) }
}

function round(value: number): number {
  return Math.round(value * 100) / 100
}
