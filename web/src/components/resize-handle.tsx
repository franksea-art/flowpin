import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Tooltip } from '@/components/ui/tooltip'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { clampSide, nextSideWidth, showSideWidth, SIDE_MIN } from '@/lib/side-width'

/**
 * The left edge of the right column: drag it, or focus it and press the arrows, to change the column's width.
 * Goes inside the column, which must be positioned. limit: the widest this place allows; at SIDE_MIN there's no handle.
 */
export function ResizeHandle({ limit }: { limit: number }) {
  const { panels } = useCanvasUi()
  const { width: chosen, resize } = panels.side
  const width = clampSide(chosen, limit)
  const drag = useRef<{ x: number; from: number; to: number }>(undefined)
  const [dragging, setDragging] = useState(false)
  const room = limit > SIDE_MIN

  useEffect(() => {
    if (!dragging) return
    // The window narrowed mid-drag and took the handle away: nothing is left to hear the release.
    if (!room) return setDragging(false)
    const root = document.documentElement
    root.dataset.sideResizing = ''
    return () => {
      delete root.dataset.sideResizing
      if (!drag.current) return
      // The column closed mid-drag: the page goes back to the width that was kept.
      drag.current = undefined
      showSideWidth(chosen)
    }
  }, [dragging, chosen, room])

  if (!room) return null

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    // No text selection and no focus from a drag: focus would open the tooltip over the column.
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { x: event.clientX, from: width, to: width }
    setDragging(true)
  }
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const current = drag.current
    if (!current) return
    const to = clampSide(current.from + current.x - event.clientX, limit)
    if (to === current.to) return
    current.to = to
    showSideWidth(to)
  }
  // Comes after both a release and a cancel.
  const onLostPointerCapture = () => {
    // Even with nothing to keep: an arrow pressed mid-drag has already set the width.
    setDragging(false)
    const current = drag.current
    if (!current) return
    drag.current = undefined
    if (current.to !== current.from) resize(current.to)
    // The page showed the picked width while it was wider than this place allows: back to it.
    else showSideWidth(chosen)
  }
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = nextSideWidth(width, event.key, event.shiftKey, limit)
    if (next === undefined) return
    // The viewer pages through screens and Play steps on the same arrows.
    event.preventDefault()
    if (next !== width) resize(next)
  }

  return (
    <Tooltip
      content="Drag to resize, double-click to reset"
      side="left"
      followCursor="y"
      hoverable={false}
      forceOpen={dragging ? false : undefined}
    >
      <div
        role="separator"
        tabIndex={0}
        aria-label="Resize the column"
        aria-orientation="vertical"
        aria-valuemin={SIDE_MIN}
        aria-valuemax={limit}
        aria-valuenow={width}
        aria-valuetext={`${width} pixels wide`}
        // The viewer's arrow keys listen before anyone else; this keeps them quiet here.
        data-hotkeys-off
        data-dragging={dragging || undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onLostPointerCapture={onLostPointerCapture}
        onDoubleClick={() => resize(SIDE_MIN)}
        onKeyDown={onKeyDown}
        className="group absolute inset-y-0 -left-1.5 z-10 flex w-3 cursor-col-resize touch-none items-center justify-center select-none pointer-coarse:-left-3 pointer-coarse:w-6"
      >
        <span
          aria-hidden
          className="h-10 w-1 rounded-full bg-muted-foreground opacity-0 transition-opacity duration-80 group-hover:opacity-100 group-focus-visible:bg-ring group-focus-visible:opacity-100 group-data-dragging:bg-foreground group-data-dragging:opacity-100 pointer-coarse:opacity-100"
        />
      </div>
    </Tooltip>
  )
}
