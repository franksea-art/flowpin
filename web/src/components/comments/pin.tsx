import type { ComponentProps } from 'react'
import { fontWeights } from '@/lib/font-weight'
import { typeClass } from '@/lib/type-scale'
import { cn } from '@/lib/utils'
import type { CanvasComment } from '@shared/api'
import { hasUnsent } from '@shared/pins'
import { commentNumber, kindLabel, shortText, statusView } from './comment-info'

/**
 * A numbered circle. Status is the color and a corner icon; a sent pin has no icon, since that's its usual state.
 * The ring matches the number's color: on any screenshot either the ring or the fill stays visible.
 */
export function PinMark({ comment, className }: { comment: CanvasComment; className?: string }) {
  const { color, icon: Glyph } = statusView(comment)
  return (
    <span
      aria-hidden
      className={cn(
        'relative inline-flex size-7 shrink-0 items-center justify-center rounded-full border-2 border-current tabular-nums',
        typeClass('micro'),
        color,
        className,
      )}
      style={{ fontVariationSettings: fontWeights.bold }}
    >
      {commentNumber(comment)}
      {(comment.status !== 'open' || hasUnsent(comment)) && (
        <span className="absolute -right-2 -bottom-1.5 flex size-4 items-center justify-center rounded-full border bg-surface-3 text-foreground">
          <Glyph size={10} stroke={2} />
        </span>
      )}
    </span>
  )
}

interface PinProps extends Omit<ComponentProps<'button'>, 'children'> {
  comment: CanvasComment
  selected: boolean
}

export function Pin({ comment, selected, className, ...props }: PinProps) {
  const label = `${kindLabel(comment.kind)} ${commentNumber(comment)}, ${statusView(comment).label.toLowerCase()}: ${shortText(comment)}`
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={selected}
      title={label}
      className={cn(
        'pointer-events-auto cursor-pointer rounded-full outline-fluid-accent hover:z-10 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-foreground focus-visible:halo',
        selected && 'z-10 outline-2 halo',
        className,
      )}
      {...props}
    >
      {/* For a finger the hit area is wider than the circle. Neighboring pins sit 12 px apart, so the areas don't overlap. */}
      <PinMark comment={comment} className="pointer-coarse:after:absolute pointer-coarse:after:-inset-1.5" />
    </button>
  )
}
