import { useState, type CSSProperties } from 'react'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { cn } from '@/lib/utils'
import { commentNodeId } from '@shared/pins'
import type { PlacedNode } from '@shared/schema'
import { commentNumber, DRAFT_LINE, isArea, regionOf, statusView, type Region } from './comment-info'
import { CommentComposer } from './comment-composer'
import { Pin } from './pin'

export type PinPlace = 'canvas' | 'viewer'

/** Half a pin at its on-screen size: at the edge of the image an area's pin moves in by this much and stays whole. */
const PIN_HALF = 'calc(var(--spacing) * 3.5 / var(--canvas-zoom, 1))'

/** Pins at points and areas of the image. The parent is the box the percentages are measured against. */
export function PointPins({ node, place }: { node: PlacedNode; place: PinPlace }) {
  const { pins, selectedComment, selectComment, draft, draftPlace } = useCanvasUi()
  // The pin under the pointer or keyboard focus shows its frame at a zoom where frames are hidden.
  const [hot, setHot] = useState<string>()
  const target = draft.draft?.target
  const placed = pins.flatMap((comment) => {
    const region = commentNodeId(comment) === node.id ? regionOf(comment.target) : undefined
    return region ? [{ comment, region }] : []
  })
  const composing = draftPlace === place && target?.nodeId === node.id ? regionOf(target) : undefined
  const cool = (id: string) => setHot((current) => (current === id ? undefined : current))

  return (
    <>
      {/* Frames go first, under every pin: a line must not cross another comment's number. */}
      {placed.map(
        ({ comment, region }) =>
          isArea(region) && (
            <AreaFrame
              key={comment.id}
              region={region}
              line={statusView(comment).line}
              selected={comment.id === selectedComment?.id}
              shown={comment.id === hot}
            />
          ),
      )}
      {composing && isArea(composing) && <AreaFrame region={composing} line={DRAFT_LINE} shown />}
      {placed.map(({ comment, region }) => (
        <Pin
          key={comment.id}
          comment={comment}
          selected={comment.id === selectedComment?.id}
          onClick={() => selectComment(comment, 'pin')}
          onPointerEnter={() => setHot(comment.id)}
          onPointerLeave={() => cool(comment.id)}
          onFocus={() => setHot(comment.id)}
          onBlur={() => cool(comment.id)}
          className="absolute -translate-1/2 unzoom"
          style={pinStyle(region)}
        />
      ))}
      {composing && <CommentComposer className="absolute -translate-1/2 unzoom" style={pinStyle(composing)} />}
    </>
  )
}

/** An area's pin sits on its top right corner: the middle is what the comment is about, and the form opens beside the frame. */
function pinStyle(region: Region): CSSProperties {
  if (!isArea(region)) return { left: `${region.x}%`, top: `${region.y}%` }
  return {
    left: `clamp(${PIN_HALF}, ${region.x + region.w}%, calc(100% - ${PIN_HALF}))`,
    top: `clamp(${PIN_HALF}, ${region.y}%, calc(100% - ${PIN_HALF}))`,
  }
}

interface AreaFrameProps {
  region: Region
  /** Border and outline colors: the comment's status, or `DRAFT_LINE`. */
  line: string
  selected?: boolean
  /** Visible at any zoom. Without it the canvas hides the frame when zoomed out, see `area-frame`. */
  shown?: boolean
}

/** It takes no clicks: the pins and the screenshot under it keep them. */
export function AreaFrame({ region, line, selected = false, shown = false }: AreaFrameProps) {
  return (
    <span
      aria-hidden
      data-selected={selected || undefined}
      data-shown={selected || shown || undefined}
      className={cn('pointer-events-none absolute area-frame', line)}
      style={{ left: `${region.x}%`, top: `${region.y}%`, width: `${region.w}%`, height: `${region.h}%` }}
    />
  )
}

/** Pins for the whole screen: a row above the card. */
export function NodePins({ node, place, className }: { node: PlacedNode; place: PinPlace; className?: string }) {
  const { pins, selectedComment, selectComment, draft, draftPlace } = useCanvasUi()
  const whole = pins
    .filter((comment) => commentNodeId(comment) === node.id && !regionOf(comment.target))
    .sort((a, b) => commentNumber(a) - commentNumber(b))
  const target = draft.draft?.target
  const composing = draftPlace === place && target?.type === 'node' && target.nodeId === node.id
  if (whole.length === 0 && !composing) return null

  return (
    <div className={cn('flex gap-3', className)}>
      {whole.map((comment) => (
        <Pin
          key={comment.id}
          comment={comment}
          selected={comment.id === selectedComment?.id}
          onClick={() => selectComment(comment, 'pin')}
        />
      ))}
      {composing && <CommentComposer />}
    </div>
  )
}
