import { IconChevronsRight } from '@tabler/icons-react'
import { useMemo } from 'react'
import { ApprovedSign } from '@/components/canvas/approved-mark'
import { APPROVED_LABEL, hasPicture } from '@/components/canvas/node-labels'
import { say, useApproval, type SayPlace } from '@/components/canvas/use-approval'
import { IconButton } from '@/components/icon-button'
import { useMoveViewer } from '@/components/viewer/viewer-controls'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { useSize } from '@/lib/size-context'
import { cn } from '@/lib/utils'
import type { PlacedNode } from '@shared/schema'
import { screenOrder } from './screen-tree'

interface ReviewCount {
  /** Screens that can take the mark, in screen list order: forks and notes can't. */
  screens: PlacedNode[]
  done: number
}

export function useReviewCount(): ReviewCount {
  const { canvas } = useCanvasUi()
  const { approved } = useApproval()
  const screens = useMemo(() => (canvas.iteration ? screenOrder(canvas.iteration).filter(hasPicture) : []), [canvas.iteration])
  const done = useMemo(() => screens.filter((node) => approved.has(node.id)).length, [screens, approved])
  return { screens, done }
}

/**
 * The next screen without the mark after the current one, going round from the end of the list.
 * The current screen comes last: when it's the only one left, the canvas still has somewhere to go.
 */
function nextToReview(screens: readonly PlacedNode[], approved: ReadonlySet<string>, currentId?: string) {
  const start = screens.findIndex((node) => node.id === currentId)
  const order = start < 0 ? screens : [...screens.slice(start + 1), ...screens.slice(0, start + 1)]
  return order.find((node) => !approved.has(node.id))
}

interface ReviewProgressProps {
  place: SayPlace
  /** Without the viewer's "Looks good" button next to it, a bare "12 of 30" needs the sign to say what it counts. */
  sign: boolean
}

/**
 * How many screens of the shown iteration look good, and a way to the next one without the mark.
 * Nothing before the first mark: “0 of 30” would only add pressure.
 */
export function ReviewProgress({ place, sign }: ReviewProgressProps) {
  const { canvas, goToScreen, viewerNode } = useCanvasUi()
  const { approved } = useApproval()
  const moveViewer = useMoveViewer()
  const size = useSize()
  const { screens, done } = useReviewCount()
  if (done === 0) return null

  const all = done === screens.length
  const next = all ? undefined : nextToReview(screens, approved, place === 'viewer' ? viewerNode?.id : canvas.selectedNodeId)

  const go = (node: PlacedNode) => {
    if (place === 'viewer') {
      if (node.id === viewerNode?.id || !moveViewer(node.id)) return
    } else {
      goToScreen(node.id)
    }
    // The screen changes away from the focus, so nothing else would tell a screen reader where it went.
    say(`Showing “${node.title}”.`, place)
  }

  return (
    <div className={cn('flex shrink-0 items-center gap-1', place === 'canvas' && '-my-1.5')}>
      <span
        title={`Screens marked “${APPROVED_LABEL}” on this iteration`}
        className={cn('flex items-center gap-1 whitespace-nowrap text-muted-foreground tabular-nums', size.type.caption)}
      >
        {sign && <ApprovedSign />}
        {/* A narrow viewer bar would wrap into another row for it; beside the button, the count stays in the title and for screen readers. */}
        <span aria-hidden className={cn(place === 'viewer' && !sign && 'max-sm:hidden')}>
          {all ? 'All looks good' : `${done} of ${screens.length}`}
        </span>
        <span className="sr-only">
          {all ? 'All screens look good' : `${APPROVED_LABEL}: ${done} of ${screens.length} screens`}
        </span>
      </span>
      {next && (
        <IconButton
          label={`Next screen without “${APPROVED_LABEL}”`}
          side={place === 'viewer' ? 'top' : 'bottom'}
          onClick={() => go(next)}
        >
          <IconChevronsRight />
        </IconButton>
      )}
    </div>
  )
}
