import { IconArrowsHorizontal, IconPhotoOff } from '@tabler/icons-react'
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { seenTheme, shownVersion } from '@/components/canvas/screen-version'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { assetUrl } from '@/lib/api'
import { nativeSize, type Size } from '@/lib/screen-size'
import { typeClass } from '@/lib/type-scale'
import { usePreviousIteration } from '@/lib/use-previous-iteration'
import { cn } from '@/lib/utils'
import type { Asset, PlacedNode } from '@shared/schema'

/** "After" is the usual viewer, "Side by side" puts before on the left and after on the right, "Slider" stacks them with a divider. */
export type CompareView = 'after' | 'side' | 'swipe'

/** Caption above a screenshot: one line. */
export const CAPTION_HEIGHT = 24
/** Between screenshots in "Side by side": the same as the row's gap-4. */
export const SIDE_GAP = 16
/** Narrower than this, a "Side by side" screenshot can't be read, so a narrow window keeps only "Slider". */
export const SIDE_MIN = 280

/** How much room the screenshots take together at native size: one after another in width side by side, one on top of the other in "Slider". */
export function comparedSize(view: CompareView, after: Size, before: Size): Size {
  const height = Math.max(after.height, before.height)
  if (view === 'side') return { width: after.width + before.width, height }
  if (view === 'swipe') return { width: Math.max(after.width, before.width), height }
  return after
}

/** short is the caption when "Iteration N" doesn't fit: "Before". */
export type Before = { number: number; label: string; short: string } & (
  | { status: 'loading' }
  | { status: 'failed'; retry: () => void }
  | { status: 'ready'; asset: Asset; native: Size; alt: string }
)

/**
 * The same screen in the previous iteration, in the theme shown now. None means there is nothing to compare:
 * the screen didn't change, it's new, it has no picture, or it used to be a node of another kind.
 */
export function useBefore(node: PlacedNode): Before | undefined {
  const { canvas, screenTheme } = useCanvasUi()
  const comparable = node.change === 'changed' && node.asset !== undefined
  const previous = usePreviousIteration(canvas.flow, canvas.iteration, comparable)
  if (!comparable || !previous) return undefined

  const { number } = previous
  const label = `Iteration ${number}`
  const short = 'Before'
  if (previous.status === 'loading') return { number, label, short, status: 'loading' }
  if (previous.status === 'failed') return { number, label, short, status: 'failed', retry: previous.retry }

  const earlier = previous.iteration.nodes.find((item) => item.id === node.id)
  if (!earlier?.asset || earlier.kind !== node.kind) return undefined
  const theme = seenTheme(node, screenTheme)
  const { asset, capture } = shownVersion(earlier, theme)
  if (!asset) return undefined
  // The previous iteration didn't have this theme: show the one it has and say so.
  const own = seenTheme(earlier, theme)
  const only = own === theme ? '' : `, ${own === 'dark' ? 'dark only' : 'light only'}`
  const ownLabel = label + only
  return {
    number,
    status: 'ready',
    label: ownLabel,
    short: short + only,
    asset,
    native: nativeSize(asset, capture, previous.iteration.platform),
    alt: `Screenshot: ${node.title}, ${ownLabel.toLowerCase()}`,
  }
}

interface FigureProps {
  caption: string
  width: number
  children: ReactNode
}

/** A screenshot captioned with its iteration. */
export function Figure({ caption, width, children }: FigureProps) {
  return (
    <figure className="flex shrink-0 flex-col" style={{ width }}>
      <figcaption
        title={caption}
        style={{ height: CAPTION_HEIGHT }}
        className={cn('truncate leading-6 text-muted-foreground', typeClass('caption'))}
      >
        {caption}
      </figcaption>
      {children}
    </figure>
  )
}

/**
 * The previous screenshot: just an image, no pins. While the iteration loads or if it failed, a box of the same size
 * says what's going on. width is for "Slider", where the screenshot is narrower than the frame.
 */
export function BeforePicture({ before, placeholder, width }: { before: Before; placeholder: Size; width?: number }) {
  const [brokenFile, setBrokenFile] = useState<string>()
  // A new element means a new request: the browser won't refetch an image that already failed.
  const [attempt, setAttempt] = useState(0)
  const broken = before.status === 'ready' && brokenFile === before.asset.file
  const retry = () => {
    setBrokenFile(undefined)
    setAttempt((value) => value + 1)
  }
  if (before.status === 'ready' && !broken) {
    return (
      <img
        key={attempt}
        src={assetUrl(before.asset.file)}
        width={before.asset.width}
        height={before.asset.height}
        alt={before.alt}
        draggable={false}
        onError={() => setBrokenFile(before.asset.file)}
        style={{ width }}
        className={cn('block h-auto rounded-md canvas-hairline', width === undefined && 'w-full')}
      />
    )
  }
  const ratio = before.status === 'ready' ? before.native : placeholder
  return (
    <div style={{ width, aspectRatio: `${ratio.width} / ${ratio.height}` }} className="relative w-full">
      {before.status === 'loading' && <Skeleton className="absolute inset-0 motion-reduce:animate-none" />}
      <div
        role={before.status === 'loading' ? 'status' : undefined}
        className={cn(
          'absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-md p-4 text-center text-pretty text-muted-foreground',
          before.status !== 'loading' && 'bg-surface-2 canvas-hairline',
          typeClass('body'),
        )}
      >
        <BeforeStatus before={before} onRetryPicture={broken ? retry : undefined} />
      </div>
    </div>
  )
}

/**
 * What's up with the previous screenshot: loading, the iteration failed to load, or the screenshot itself didn't arrive.
 * onRetryPicture is passed only when the screenshot didn't arrive.
 */
function BeforeStatus({ before, onRetryPicture }: { before: Before; onRetryPicture?: () => void }) {
  const { number } = before
  if (before.status === 'loading') return <>Loading iteration {number}…</>
  if (before.status === 'failed') {
    return (
      <>
        Couldn’t load iteration {number}.
        <RetryButton onClick={before.retry} />
      </>
    )
  }
  if (!onRetryPicture) return null
  return (
    <>
      <IconPhotoOff aria-hidden size={20} stroke={1.5} />
      The screenshot from iteration {number} didn’t load.
      <RetryButton onClick={onRetryPicture} />
    </>
  )
}

function RetryButton({ onClick }: { onClick: () => void }) {
  return (
    <Button type="button" variant="tertiary" onClick={onClick}>
      Try again
    </Button>
  )
}

interface SwipeProps {
  before: Before
  after: { asset: Asset; alt: string; number: number }
  /** On-screen width of each screenshot: they share one scale, but their native sizes may differ. */
  beforeWidth: number
  afterWidth: number
  height: number
}

/** Keyboard step of the divider, in percent of the width. With Shift the arrows step like PageUp and PageDown. */
const SMALL_STEP = 2
const BIG_STEP = 10
/** A finger that moved less than this tapped rather than dragged. */
const TAP_SLOP = 4

function nextSplit(split: number, key: string, shift: boolean): number | undefined {
  const step = shift ? BIG_STEP : SMALL_STEP
  if (key === 'ArrowLeft' || key === 'ArrowDown') return split - step
  if (key === 'ArrowRight' || key === 'ArrowUp') return split + step
  if (key === 'PageDown') return split - BIG_STEP
  if (key === 'PageUp') return split + BIG_STEP
  if (key === 'Home') return 0
  if (key === 'End') return 100
  return undefined
}

/**
 * Screenshots stacked top to top: before on the left of the divider, after on the right. The divider moves with the
 * mouse, a finger and the arrow keys. No pins here: they belong to one screenshot, and two are visible at once.
 */
export function Swipe({ before, after, beforeWidth, afterWidth, height }: SwipeProps) {
  const [split, setSplit] = useState(50)
  const box = useRef<HTMLDivElement>(null)
  const width = Math.max(beforeWidth, afterWidth)
  const caption = useRef<HTMLElement>(null)
  const probe = useRef<HTMLSpanElement>(null)
  const [tight, setTight] = useState(false)
  const afterLabel = `Iteration ${after.number}`

  // When both captions don't fit, show "Before" and "After": a scrap like "Iterat…" doesn't say which is which.
  useLayoutEffect(() => {
    if (probe.current && caption.current) setTight(probe.current.offsetWidth > caption.current.clientWidth)
  }, [width, before.label, afterLabel])

  const pressedAt = useRef<{ x: number; y: number }>(undefined)

  const moveTo = (clientX: number) => {
    const rect = box.current?.getBoundingClientRect()
    if (!rect || rect.width === 0) return
    setSplit(clamp(((clientX - rect.left) / rect.width) * 100))
  }

  // A finger moves the divider only sideways: up and down scroll the page, and the browser sends pointercancel.
  // So a touch moves the divider only when the finger lifts where it went down.
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    pressedAt.current = { x: event.clientX, y: event.clientY }
    if (event.pointerType === 'mouse') moveTo(event.clientX)
  }
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) moveTo(event.clientX)
  }
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const start = pressedAt.current
    pressedAt.current = undefined
    if (event.pointerType === 'mouse' || !start) return
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) < TAP_SLOP) moveTo(event.clientX)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = nextSplit(split, event.key, event.shiftKey)
    if (next === undefined) return
    // Otherwise up and down would also scroll the screenshot.
    event.preventDefault()
    setSplit(clamp(next))
  }

  const ready = before.status === 'ready'
  const percent = Math.round(split)

  return (
    <figure className="m-auto flex shrink-0 flex-col" style={{ width }}>
      <figcaption
        ref={caption}
        style={{ height: CAPTION_HEIGHT }}
        className={cn(
          'relative flex justify-between gap-4 overflow-hidden leading-6 text-muted-foreground',
          typeClass('caption'),
        )}
      >
        {/* Full captions out of flow show whether both fit. When wider than the caption, they don't make the viewer scroll. */}
        <span ref={probe} aria-hidden className="invisible absolute flex w-max gap-4 whitespace-nowrap">
          <span>{before.label}</span>
          <span>{afterLabel}</span>
        </span>
        <span className="truncate" title={before.label}>
          {tight ? before.short : before.label}
        </span>
        <span className="shrink-0" title={tight ? afterLabel : undefined}>
          {tight ? 'After' : afterLabel}
        </span>
      </figcaption>
      <div
        ref={box}
        onPointerDown={ready ? onPointerDown : undefined}
        onPointerMove={ready ? onPointerMove : undefined}
        onPointerUp={ready ? onPointerUp : undefined}
        onPointerCancel={() => {
          pressedAt.current = undefined
        }}
        style={{ height }}
        className={cn('relative touch-pan-y touch-pinch-zoom select-none', ready && 'cursor-ew-resize')}
      >
        <img
          src={assetUrl(after.asset.file)}
          width={after.asset.width}
          height={after.asset.height}
          alt={after.alt}
          draggable={false}
          style={{ width: afterWidth }}
          className="absolute top-0 left-0 block h-auto rounded-md canvas-hairline"
        />
        {ready ? (
          <>
            <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}>
              <BeforePicture before={before} placeholder={before.native} width={beforeWidth} />
            </div>
            <div
              role="slider"
              tabIndex={0}
              aria-label="Divider between iterations"
              aria-orientation="horizontal"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
              aria-valuetext={`Iteration ${before.number} on the left, ${percent}% of the width; iteration ${after.number} on the right`}
              onKeyDown={onKeyDown}
              style={{ left: `${split}%` }}
              className="group absolute inset-y-0 w-6 -translate-x-1/2 cursor-ew-resize outline-none"
            >
              <span aria-hidden className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-fluid-accent" />
              <span
                aria-hidden
                className="sticky top-1/2 flex size-6 items-center justify-center rounded-full bg-fluid-accent text-background group-focus-visible:outline-2 group-focus-visible:outline-foreground group-focus-visible:halo"
              >
                <IconArrowsHorizontal size={14} stroke={2} />
              </span>
            </div>
          </>
        ) : (
          <div className="absolute inset-x-0 top-0 flex justify-center p-4">
            <div
              // Inside a live region the "Try again" button would be read as part of the message.
              role={before.status === 'loading' ? 'status' : undefined}
              className={cn(
                'flex max-w-full flex-col items-center gap-2 rounded-md bg-surface-3 px-4 py-3 text-center shadow-surface-3',
                typeClass('body'),
              )}
            >
              <BeforeStatus before={before} />
            </div>
          </div>
        )}
      </div>
    </figure>
  )
}

function clamp(value: number): number {
  return Math.min(100, Math.max(0, value))
}
