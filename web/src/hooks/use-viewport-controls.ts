import { useReactFlow, useReactFlowStoreApi, type Rect, type XYPosition } from '@xyflow/react'
import { useLayoutEffect, useMemo, useRef } from 'react'
import type { Covered } from './use-panels'

export const MIN_ZOOM = 0.05
/** A desktop screen in a card is several times smaller than its screenshot: reaching its pixels takes more than 200%. */
export const MAX_ZOOM = 4

/** Below this, card text can't be read: the canvas zooms in as well as moving to such a screen. */
const READABLE_ZOOM = 0.5
/** A whole flow smaller than this is a mush of cards. Then the canvas opens at the start of the flow. */
const OVERVIEW_ZOOM = 0.35

/** Air between the plaques and the shown area. More on top: at small zoom the screen label sits above the card. */
const AIR: Covered = { top: 32, right: 24, bottom: 24, left: 24 }
const ZOOM_STEP = 1.2

export interface ViewportControls {
  zoomIn: () => void
  zoomOut: () => void
  /** 100%: to the screen in the middle of the free area, or the nearest one if that spot is empty. */
  zoomToFull: () => void
  /** Show the whole area. */
  fit: (box: Rect, options?: { animate?: boolean }) => void
  /** The whole flow if it's readable, otherwise its start: the first screen in the top left corner. */
  overview: (whole: Rect, start: Rect | undefined, options?: { animate?: boolean }) => void
  /** Show the area, keeping the zoom where possible. */
  goTo: (box: Rect, options?: { animate?: boolean }) => void
  /** Center on a point. The zoom stays, even when it's small. */
  centerOn: (point: XYPosition) => void
}

/** The canvas also lies under the plaques, so center and zoom are measured on the part they leave free. */
export function useViewportControls(covered: Covered): ViewportControls {
  const { setViewport, getNodes } = useReactFlow()
  const store = useReactFlowStoreApi()
  const latest = useRef(covered)
  useLayoutEffect(() => {
    latest.current = covered
  }, [covered])

  return useMemo(() => {
    const duration = (animate = true) =>
      animate && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 300 : 0

    const freeArea = () => {
      const { width, height } = store.viewportStore.getState()
      const { top, right, bottom, left } = latest.current
      return {
        top: top + AIR.top,
        left: left + AIR.left,
        centerX: (left + width - right) / 2,
        centerY: (top + height - bottom) / 2,
        width: width - left - right - AIR.left - AIR.right,
        height: height - top - bottom - AIR.top - AIR.bottom,
      }
    }
    const fittingZoom = (box: Rect) => {
      const area = freeArea()
      return clamp(Math.min(area.width / box.width, area.height / box.height), MIN_ZOOM, 1)
    }
    const ready = () => {
      const { width, height } = store.viewportStore.getState()
      return width > 0 && height > 0
    }
    const center = (box: Rect, zoom: number, animate?: boolean) => {
      if (!ready()) return
      const { centerX, centerY } = freeArea()
      void setViewport(
        {
          x: centerX - (box.x + box.width / 2) * zoom,
          y: centerY + (AIR.top - AIR.bottom) / 2 - (box.y + box.height / 2) * zoom,
          zoom,
        },
        { duration: duration(animate) },
      )
    }
    /** A tall screen won't fit whole: its top goes to the top of the free area, centered horizontally. */
    const centerOrTop = (box: Rect, zoom: number) => {
      const area = freeArea()
      if (box.height * zoom <= area.height) return center(box, zoom)
      void setViewport(
        { x: area.centerX - (box.x + box.width / 2) * zoom, y: area.top - box.y * zoom, zoom },
        { duration: duration() },
      )
    }
    const zoomTo = (next: (current: number) => number) => {
      const [x, y, current] = store.viewportStore.getState().transform
      const { centerX, centerY } = freeArea()
      const zoom = clamp(next(current), MIN_ZOOM, MAX_ZOOM)
      const ratio = zoom / current
      void setViewport(
        { x: centerX - (centerX - x) * ratio, y: centerY - (centerY - y) * ratio, zoom },
        { duration: duration() },
      )
    }

    return {
      fit: (box, options) => center(box, fittingZoom(box), options?.animate),
      overview: (whole, start, options) => {
        const zoom = fittingZoom(whole)
        if (zoom >= OVERVIEW_ZOOM || !start || !ready()) return center(whole, zoom, options?.animate)
        const area = freeArea()
        // In a short window a phone screen should fit its height, but the zoom never goes below the overview.
        const startZoom = clamp(area.height / start.height, OVERVIEW_ZOOM, READABLE_ZOOM)
        void setViewport(
          { x: area.left - start.x * startZoom, y: area.top - start.y * startZoom, zoom: startZoom },
          { duration: duration(options?.animate) },
        )
      },
      goTo: (box, options) => {
        const zoom = store.viewportStore.getState().transform[2]
        const fitting = fittingZoom(box)
        center(box, zoom < READABLE_ZOOM || zoom > fitting ? fitting : zoom, options?.animate)
      },
      centerOn: ({ x, y }) => center({ x, y, width: 0, height: 0 }, store.viewportStore.getState().transform[2]),
      zoomIn: () => zoomTo((zoom) => zoom * ZOOM_STEP),
      zoomOut: () => zoomTo((zoom) => zoom / ZOOM_STEP),
      zoomToFull: () => {
        const [x, y, zoom] = store.viewportStore.getState().transform
        const { centerX, centerY } = freeArea()
        const point = { x: (centerX - x) / zoom, y: (centerY - y) / zoom }
        const cards = getNodes()
          .filter((node) => node.type === 'card')
          .map((node) => ({ ...node.position, width: node.width ?? 0, height: node.height ?? 0 }))
        const nearest = closest(cards, point)
        if (!nearest || distance(nearest, point) === 0) return zoomTo(() => 1)
        centerOrTop(nearest, 1)
      },
    }
  }, [setViewport, getNodes, store])
}

function closest(boxes: readonly Rect[], point: XYPosition): Rect | undefined {
  let best: Rect | undefined
  for (const box of boxes) if (!best || distance(box, point) < distance(best, point)) best = box
  return best
}

/** From the point to the rectangle's edge. Zero inside. */
function distance(box: Rect, { x, y }: XYPosition): number {
  return Math.hypot(Math.max(box.x - x, 0, x - box.x - box.width), Math.max(box.y - y, 0, y - box.y - box.height))
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}
