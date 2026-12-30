import type { CanvasComment } from '@shared/api'
import { statusView } from './comment-info'

export function StatusLabel({ comment }: { comment: CanvasComment }) {
  const { label, icon: Glyph } = statusView(comment)
  return (
    <span className="inline-flex shrink-0 items-center gap-1">
      <Glyph aria-hidden size={12} stroke={1.5} />
      {label}
    </span>
  )
}
