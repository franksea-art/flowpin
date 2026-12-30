import { IconPhotoOff } from '@tabler/icons-react'
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent } from 'react'
import { DRAFT_LINE, isArea, type Region } from '@/components/comments/comment-info'
import { AreaFrame, PointPins, type PinPlace } from '@/components/comments/pin-layer'
import { useIsMac } from '@/components/ui/command-menu'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { nodeTarget } from '@/hooks/use-draft'
import { assetUrl, isShared } from '@/lib/api'
import { typeClass } from '@/lib/type-scale'
import { cn } from '@/lib/utils'
import { TEXT_LINE_HEIGHT, TEXT_PADDING } from '@shared/layout'
import type { Asset, PlacedNode, ScreenTheme } from '@shared/schema'
import type { Point } from './edge-route'
import { textLines } from './picture-box'
import { shownVersion, VERSION_LABEL } from './screen-version'
import { useAreaDrag } from './use-area-drag'

const CENTER: Point = { x: 50, y: 50 }
const START: Region = { ...CENTER, w: 0, h: 0 }
const ARROWS: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
}

/** The screenshot or terminal text that takes pins and areas: on the card and in the large viewer. */
export function ScreenSurface({ node, place }: { node: PlacedNode; place: PinPlace }) {
  const { commentMode, startComment, openViewer, screenTheme } = useCanvasUi()
  const { asset, theme } = shownVersion(node, screenTheme)
  const area = useRef<HTMLDivElement>(null)
  const { missing, onError } = useFailedPicture(asset)
  // From the keyboard: the point, and the area that Alt and the arrows stretch from it.
  const [aim, setAim] = useState<Region>()
  const alt = useIsMac() ? 'Option' : 'Alt'
  const drag = useAreaDrag({
    enabled: commentMode && !missing,
    touch: place === 'canvas',
    pointAt: (event) => percentAt(area.current, event),
    onArea: (region) => startComment(node, { type: 'area', nodeId: node.id, ...region }),
  })

  const onClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (drag.swallowClick(event)) return
    if (!commentMode) {
      const card = event.currentTarget.closest('.react-flow__node')
      return openViewer(node.id, card?.querySelector<HTMLElement>('[data-card-header]') ?? undefined)
    }
    if (missing) return startComment(node, nodeTarget(node))
    // detail 0 means the button was pressed from the keyboard, and such a click has no coordinates.
    if (event.detail === 0 && aim && isArea(aim)) return startComment(node, { type: 'area', nodeId: node.id, ...aim })
    const point = event.detail === 0 ? (aim ?? START) : percentAt(area.current, event)
    startComment(node, { type: 'point', nodeId: node.id, x: point.x, y: point.y })
  }

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const direction = ARROWS[event.key]
    if (!commentMode || missing || !direction) return
    event.preventDefault()
    const step = event.shiftKey ? 10 : 2
    const stretch = event.altKey
    // The first stretch opens a small square at the point, so the key shows something at once. Later ones grow or shrink it.
    // The area stays inside the image: its corner can't go past the edge, and the point stops where the area would.
    setAim((current = START) =>
      stretch
        ? {
            ...current,
            w: clampPercent(isArea(current) ? current.w + direction.x * step : step, 100 - current.x),
            h: clampPercent(isArea(current) ? current.h + direction.y * step : step, 100 - current.y),
          }
        : {
            ...current,
            x: clampPercent(current.x + direction.x * step, 100 - current.w),
            y: clampPercent(current.y + direction.y * step, 100 - current.h),
          },
    )
  }

  return (
    <div data-screen-picture className="relative size-full">
      {/* The rounding clips only the screenshot: a pin at the very edge must stay fully visible. */}
      <div data-screen-image className="size-full overflow-hidden rounded-md">
        <ScreenImage node={node} asset={asset} theme={theme} missing={missing} onError={onError} />
      </div>

      {(commentMode || place === 'canvas') && (
        <button
          ref={drag.surface}
          type="button"
          data-screen-surface
          // Outside comment mode the card title does the same, so the button is redundant for Tab and screen readers.
          tabIndex={commentMode ? 0 : -1}
          aria-hidden={!commentMode}
          // At small zoom there is no label above the card, so the title goes in the screenshot's own tooltip.
          title={commentMode ? undefined : node.title}
          aria-label={
            missing
              ? `Comment on the whole screen: ${node.title}`
              : `Place a pin or select an area: ${node.title}. Arrow keys move the point, ${alt} and arrow keys stretch an area from it, Enter places it`
          }
          onClick={onClick}
          onKeyDown={onKeyDown}
          onBlur={() => setAim(undefined)}
          {...drag.handlers}
          className={cn(
            'absolute inset-0 rounded-md focus-inset',
            commentMode ? 'cursor-crosshair select-none' : 'cursor-zoom-in',
            // On the canvas a finger draws the area; the browser mustn't take the drag for its own gesture.
            commentMode && place === 'canvas' && 'touch-none',
          )}
        />
      )}

      <div ref={area} className="pointer-events-none absolute" style={areaStyle(node)}>
        {commentMode && aim && (
          <>
            {isArea(aim) && <AreaFrame region={aim} line={DRAFT_LINE} shown />}
            <span
              aria-hidden
              className="absolute size-5 -translate-1/2 rounded-full border-2 border-status-draft-foreground bg-status-draft/50 unzoom"
              style={{ left: `${aim.x}%`, top: `${aim.y}%` }}
            />
          </>
        )}
        {!missing && <PointPins node={node} place={place} />}
        {drag.frame && <AreaFrame region={drag.frame} line={DRAFT_LINE} shown />}
      </div>
    </div>
  )
}

/** A screenshot that failed to load, while the server restarted for one. Once the connection is back, it is tried again. */
export function useFailedPicture(asset: Asset | undefined) {
  const { canvas } = useCanvasUi()
  const [failedFile, setFailedFile] = useState<string>()
  useEffect(() => {
    if (canvas.online) setFailedFile(undefined)
  }, [canvas.online])
  return { missing: asset !== undefined && failedFile === asset.file, onError: setFailedFile }
}

interface ScreenImageProps {
  node: PlacedNode
  /** The version on screen, from shownVersion. */
  asset?: Asset
  theme: ScreenTheme
  missing: boolean
  onError: (file: string) => void
}

/** What a screen looks like: its screenshot, a note that it didn't load, or terminal text. */
export function ScreenImage({ node, asset, theme, missing, onError }: ScreenImageProps) {
  if (asset && !missing) {
    return (
      <Picture
        asset={asset}
        alt={`Screenshot: ${node.title}${node.assetDark ? `, ${VERSION_LABEL[theme].toLowerCase()}` : ''}`}
        onError={onError}
      />
    )
  }
  if (asset) return <MissingImage width={asset.width} height={asset.height} />
  return (
    <pre
      style={{ padding: TEXT_PADDING, lineHeight: `${TEXT_LINE_HEIGHT}px` }}
      className={cn('min-h-full w-max min-w-full bg-surface-2 font-mono text-foreground', typeClass('caption'))}
    >
      {node.text}
    </pre>
  )
}

interface PictureProps {
  asset: Asset
  alt: string
  onError: (file: string) => void
}

/** The other version of a screen loads off to the side first; the old one stays until then, so a theme switch doesn't flash. */
function Picture({ asset, alt, onError }: PictureProps) {
  const [shown, setShown] = useState(asset)

  useEffect(() => {
    if (asset.file === shown.file) return
    let stale = false
    const image = new Image()
    const show = () => {
      if (!stale) setShown(asset)
    }
    image.onload = () => void image.decode().then(show, show)
    image.onerror = () => {
      if (!stale) onError(asset.file)
    }
    image.src = assetUrl(asset.file)
    return () => {
      stale = true
      image.src = ''
    }
  }, [asset, shown, onError])

  return (
    <img
      src={assetUrl(shown.file)}
      width={shown.width}
      height={shown.height}
      alt={alt}
      decoding="sync"
      draggable={false}
      onError={() => onError(shown.file)}
      className="block h-auto w-full"
    />
  )
}

function MissingImage({ width, height }: { width: number; height: number }) {
  return (
    <div
      style={{ aspectRatio: `${width} / ${height}` }}
      className={cn(
        'flex w-full flex-col items-center justify-center gap-2 bg-surface-2 p-4 text-center text-muted-foreground',
        typeClass('body'),
      )}
    >
      <IconPhotoOff aria-hidden size={20} stroke={1.5} />
      {isShared
        ? 'This screenshot isn’t in the file. Ask the person who sent it.'
        : 'The screenshot didn’t load. Ask the agent to publish the flow again.'}
    </div>
  )
}

/** The box pin and hotspot percentages count from: the whole screenshot, or the lines of terminal text. */
export function areaStyle(node: PlacedNode): CSSProperties {
  const lines = textLines(node)
  if (!lines) return { inset: 0 }
  return { top: lines.inset, left: lines.inset, right: lines.inset, height: lines.height }
}

function percentAt(area: HTMLElement | null, event: { clientX: number; clientY: number }): Point {
  if (!area) return CENTER
  const box = area.getBoundingClientRect()
  return {
    x: clampPercent(((event.clientX - box.left) / box.width) * 100),
    y: clampPercent(((event.clientY - box.top) / box.height) * 100),
  }
}

function clampPercent(value: number, max = 100): number {
  return Math.round(Math.min(max, Math.max(0, value)) * 100) / 100
}
