import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { cn } from '@/lib/utils'
import type { PlacedNode } from '@shared/schema'
import { ApprovedSign } from './approved-mark'
import { Mark } from './mark'
import { changeLabel } from './node-labels'

/**
 * The "new" or "changed" sign: a state, not a button. New is a filled dot, changed is a ring,
 * so they differ without color. The word next to it or in a tooltip is up to whoever places the sign.
 */
export function ChangeDot({ change }: { change: 'new' | 'changed' }) {
  return (
    <span
      aria-hidden
      className={cn(
        'inline-block size-2 shrink-0 rounded-full',
        change === 'new' ? 'bg-change-new' : 'border-2 border-change-changed',
      )}
    />
  )
}

/** "New" and "Changed" on a card. Same sign as in the screen list and in "What's new". */
export function ChangeMark({ node }: { node: PlacedNode }) {
  const { canvas } = useCanvasUi()
  const label = changeLabel(node, canvas.iteration?.iteration ?? 1)
  if (!label) return null
  return <Mark lead={<ChangeDot change={node.change === 'new' ? 'new' : 'changed'} />} label={label} />
}

/**
 * The change and "Looks good" signs in the overview, where the card label is already gone, so a review shows even at small zoom.
 * They sit above the screenshot's left corner, out of flow, leaving the card label in place. Screen readers skip them: they're in the button name.
 */
export function MarkStandIn({ node, approved }: { node: PlacedNode; approved: boolean }) {
  const { canvas } = useCanvasUi()
  const changed = changeLabel(node, canvas.iteration?.iteration ?? 1) !== undefined
  if (!changed && !approved) return null
  return (
    <span aria-hidden className="absolute bottom-1 left-0 flex origin-bottom-left items-center gap-1 canvas-label-stand-in">
      {changed && <ChangeDot change={node.change === 'new' ? 'new' : 'changed'} />}
      {approved && <ApprovedSign className="text-muted-foreground" />}
    </span>
  )
}
