import type { ReactNode } from 'react'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { sideCss } from '@/lib/side-width'
import { cn } from '@/lib/utils'
import { ResizeHandle } from './resize-handle'

/** The right column of the viewer and of Play. In a narrow window it isn't a column: its parts go under the screen. */
export function ViewerColumn({ className, children }: { className?: string; children: ReactNode }) {
  const { panels } = useCanvasUi()
  const limit = panels.side.limit.viewer
  return (
    <div
      // In a narrow window this is display: contents, and the width does nothing.
      style={{ width: sideCss(limit) }}
      className={cn('contents sm:relative sm:flex sm:shrink-0 sm:flex-col sm:py-3 sm:pr-3', className)}
    >
      {children}
      {panels.viewerCovered.right > 0 && <ResizeHandle limit={limit} />}
    </div>
  )
}
