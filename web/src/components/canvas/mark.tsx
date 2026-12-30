import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

interface MarkProps {
  /** Icon or number: always visible. */
  lead: ReactNode
  label: string
  title?: string
  className?: string
}

/**
 * A mark next to a title. Without room, the word wraps to a second line, which is hidden.
 * On the canvas below --word-from the word is gone entirely: the icon stays and the word moves to the tooltip.
 */
export function Mark({ lead, label, title = label, className }: MarkProps) {
  return (
    <span title={title} className={cn('flex h-6 min-w-3 flex-wrap gap-x-1 overflow-hidden leading-6', className)}>
      <span className="flex h-6 shrink-0 items-center">{lead}</span>
      <span className="canvas-word">{label}</span>
    </span>
  )
}
