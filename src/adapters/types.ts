import type { CaptureMeta } from '../shared/schema.js'

/** An adapter only captures a screen. It knows nothing about flows or the canvas. */
export interface CaptureResult {
  /** Absolute path to the screenshot. */
  path: string
  width: number
  height: number
  meta: CaptureMeta
  /** Where the asked elements ended up on the screenshot: element → x, y, w, h in %, as edges[].hotspot takes them. */
  hotspots?: Record<string, number[]>
  /** The screenshot exists, but it may not show what was asked for. */
  warnings: string[]
}
