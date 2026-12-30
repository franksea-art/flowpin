import { IconCheck } from '@tabler/icons-react'
import { useEffect } from 'react'
import { Plaque } from '@/components/plaque'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { typeClass } from '@/lib/type-scale'
import { cn } from '@/lib/utils'

const SHOWN_MS = 2500

interface DoneNoteProps {
  place: 'canvas' | 'viewer'
  /** Where it sits: at the top, clear of the bars and buttons along the bottom. */
  className?: string
}

/**
 * A short note that something worked, such as a copied screenshot. The viewer hides the canvas from screen readers,
 * so it has a region of its own, and each place speaks only for itself.
 */
export function DoneNote({ place, className }: DoneNoteProps) {
  const { done, reportDone, viewerNode } = useCanvasUi()
  const here = (place === 'viewer') === (viewerNode !== undefined)
  const shown = here ? done : undefined

  useEffect(() => {
    if (shown === undefined) return
    const timer = setTimeout(() => reportDone(undefined), SHOWN_MS)
    return () => clearTimeout(timer)
  }, [shown, reportDone])

  return (
    // Mounted from the start: a status region that appears together with its text isn't read out.
    <div role="status" className={cn('pointer-events-none flex justify-center', className)}>
      {shown !== undefined && (
        <Plaque className={cn('flex max-w-md items-start gap-2 px-3 py-2', typeClass('caption'))}>
          <IconCheck aria-hidden size={14} stroke={1.5} className="mt-px shrink-0 text-muted-foreground" />
          <p className="min-w-0 text-pretty wrap-break-word">{shown}</p>
        </Plaque>
      )}
    </div>
  )
}
