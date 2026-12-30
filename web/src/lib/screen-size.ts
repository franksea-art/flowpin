import type { Asset, CaptureMeta, Platform } from '@shared/schema'

export interface Size {
  width: number
  height: number
}

/** "fit" shows the whole screen in the free area, "width" fills the area's width and scrolls down, "full" is the native size. */
export type ViewSize = 'fit' | 'width' | 'full'

const VIEW_SIZES: readonly ViewSize[] = ['fit', 'width', 'full']

/** Fitted whole below this share of native size, it's a long page: people read it by scrolling. */
const LONG_PAGE = 0.45
/** A difference smaller than this goes unnoticed, so there's nothing to pick. */
const SAME_SIZE = 0.9
/** A typical phone screen isn't stretched further: 390x844 is 2.16. */
const PHONE_RATIO = 2.3
/** Narrower than this, the screenshot is most likely from a phone. */
const PHONE_WIDTH = 600
/** A desktop or tablet screen is no taller than it is wide: anything taller is a scrolling page. */
const SCREEN_RATIO = 1
/** Slack for browser bars and rounding: a page slightly taller than the window isn't long yet. */
const RATIO_SLACK = 1.1

/**
 * How much room the screen takes in the app itself, in CSS pixels. The screenshot is taken at screen density
 * and is 2-3 times larger: stretched to its own pixels, it looks blurry on a retina display.
 */
export function nativeSize(asset: Asset, capture: CaptureMeta | undefined, platform: Platform): Size {
  const width = nativeWidth(asset, capture?.device, platform)
  return { width, height: (asset.height * width) / asset.width }
}

function nativeWidth({ width, height }: Asset, device: string | undefined, platform: Platform): number {
  const deviceWidth = parseDevice(device)?.width
  if (deviceWidth) return isWholeWidth(width, deviceWidth) ? Math.min(deviceWidth, width) : width / 2
  if (platform === 'mobile') return width > 1000 ? width / 3 : width > 500 ? width / 2 : width
  if (width >= 2000) return width / 2
  return height > width && width > 500 && width <= 1000 ? width / 2 : width
}

/** "390×844", "390x844": the window the capture ran in. */
function parseDevice(device: string | undefined): Size | undefined {
  const match = device?.match(/^\s*(\d+(?:\.\d+)?)\s*[×xX*]\s*(\d+(?:\.\d+)?)/)
  const width = match ? Number(match[1]) : 0
  const height = match ? Number(match[2]) : 0
  return width > 0 && height > 0 ? { width, height } : undefined
}

/** The whole window width was captured, not one element: the image is wider than the window by exactly the screen density. */
function isWholeWidth(pictureWidth: number, deviceWidth: number): boolean {
  const density = pictureWidth / deviceWidth
  return density >= 0.95 && Math.abs(density - Math.round(density)) <= 0.05
}

/**
 * The screenshot is stretched further than the screen it was captured on: it's a scrolling page, not one screen.
 * A small share alone proves nothing: a typical phone in a narrow window is small too, but it's viewed whole.
 */
export function isTall(native: Size, capture: CaptureMeta | undefined): boolean {
  const device = parseDevice(capture?.device)
  const screen = device ? device.height / device.width : native.width < PHONE_WIDTH ? PHONE_RATIO : SCREEN_RATIO
  return native.height / native.width > screen * RATIO_SLACK
}

interface ShownSize {
  width: number
  /** What the switch marks. An option nearly equal to its neighbor is merged with it. */
  mode: ViewSize
  /** Visibly different options. With one, there's nothing to pick. */
  options: ViewSize[]
}

/**
 * The screenshot's width on screen. Never larger than native size. Without the user's pick a screen shows whole,
 * and a long page fills the width: whole, it would be unreadably small.
 */
export function shownSize(native: Size, room: Size, choice: ViewSize | undefined, tall: boolean): ShownSize {
  const widths: Record<ViewSize, number> = {
    fit: Math.max(1, Math.min(native.width, room.width, (room.height * native.width) / native.height)),
    width: Math.max(1, Math.min(native.width, room.width)),
    full: native.width,
  }
  // Each option is at least as large as the previous one. One nearly the same as the previous one is that one.
  const width = widths.width * SAME_SIZE > widths.fit ? 'width' : 'fit'
  const full = widths.full * SAME_SIZE > widths[width] ? 'full' : width
  const shownAs: Record<ViewSize, ViewSize> = { fit: 'fit', width, full }

  const chosen = choice ?? (tall && widths.fit < native.width * LONG_PAGE ? 'width' : 'fit')
  const mode = shownAs[chosen]
  return { width: widths[mode], mode, options: VIEW_SIZES.filter((size) => shownAs[size] === size) }
}
