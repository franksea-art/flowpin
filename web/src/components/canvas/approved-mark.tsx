import { IconThumbUpFilled } from '@tabler/icons-react'
import { isShared } from '@/lib/api'
import { cn } from '@/lib/utils'
import { Mark } from './mark'
import { APPROVED_LABEL } from './node-labels'
import { APPROVAL_NOTE, useSaid, type SayPlace } from './use-approval'

/**
 * The "Looks good" sign. A thumb, so it isn't taken for a resolved comment (a check), a success state
 * (a check in a circle) or a new screen (a dot), with or without color.
 */
export function ApprovedSign({ className }: { className?: string }) {
  return <IconThumbUpFilled aria-hidden size={12} className={cn('shrink-0', className)} />
}

/**
 * Tells screen readers what G or the menu did: the screen they changed doesn't hold the focus.
 * The viewer hides the canvas from screen readers, so each place has its own region and speaks only for itself.
 */
export function ApprovalStatus({ place }: { place: SayPlace }) {
  const said = useSaid()
  return (
    <span role="status" className="sr-only">
      {said.place === place ? said.text : ''}
    </span>
  )
}

/** "Looks good" next to a screen title. A state, not a button: the mark is set in the viewer, the menu or with G. */
export function ApprovedMark({ className }: { className?: string }) {
  // The note is for whoever sets the mark. The shared file's reader has no agent and no comments of their own.
  const title = isShared ? undefined : `${APPROVED_LABEL}. ${APPROVAL_NOTE}`
  return <Mark lead={<ApprovedSign />} label={APPROVED_LABEL} title={title} className={className} />
}
