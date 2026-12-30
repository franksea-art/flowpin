/** The right column: on the canvas, in the viewer and in Play. One width for all three, each shows as much as fits. */
export const SIDE_MIN = 320
const SIDE_MAX = 640

/** The canvas keeps this much between the minimap and the column: less, and the minimap lands on the zoom plaque. */
const CANVAS_ROOM = 232

const STEP = 16
const BIG_STEP = 64

/**
 * The width is a CSS variable on the page: while the column is dragged, only it changes, and nothing re-renders.
 * Each place clamps it to its own limit with sideCss.
 */
const SIDE_VAR = '--side-width'

export function clampSide(width: number, limit: number): number {
  return Math.min(Math.max(width, SIDE_MIN), Math.max(limit, SIDE_MIN))
}

/** occupied: everything across the window that isn't the column, the canvas's left panels and edges included. */
export function canvasSideLimit(windowWidth: number, occupied: number): number {
  return clampSide(Math.floor(windowWidth - occupied - CANVAS_ROOM), SIDE_MAX)
}

/** In the viewer and in Play the screenshot keeps at least half the window. */
export function viewerSideLimit(windowWidth: number): number {
  return clampSide(Math.floor(windowWidth / 2), SIDE_MAX)
}

/** A saved width from an older version, a broken value or none at all falls back to the narrowest. */
export function parseSideWidth(saved: string | undefined): number {
  const width = Number(saved)
  return Number.isFinite(width) ? clampSide(Math.round(width), SIDE_MAX) : SIDE_MIN
}

/** The handle sits on the column's left edge, so the left arrow widens the column. */
export function nextSideWidth(width: number, key: string, shift: boolean, limit: number): number | undefined {
  const step = shift ? BIG_STEP : STEP
  if (key === 'ArrowLeft') return clampSide(width + step, limit)
  if (key === 'ArrowRight') return clampSide(width - step, limit)
  if (key === 'Home') return SIDE_MIN
  if (key === 'End') return clampSide(SIDE_MAX, limit)
  return undefined
}

/** The column's width in a place whose limit is known: follows the handle while it's dragged. */
export function sideCss(limit: number): string {
  return `min(var(${SIDE_VAR}, ${SIDE_MIN}px), ${clampSide(limit, SIDE_MAX)}px)`
}

export function showSideWidth(width: number): void {
  document.documentElement.style.setProperty(SIDE_VAR, `${width}px`)
}
