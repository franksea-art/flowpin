import { IconThumbUp, IconThumbUpFilled } from '@tabler/icons-react'
import { useId } from 'react'
import { APPROVED_LABEL } from '@/components/canvas/node-labels'
import { APPROVAL_NOTE, useApproval } from '@/components/canvas/use-approval'
import { menuIcon } from '@/components/menu-icon'
import { Button } from '@/components/ui/button'
import { Tooltip } from '@/components/ui/tooltip'
import { ariaKeyShortcuts } from '@/lib/key-cap'
import { SHORTCUTS, useShortcutText } from '@/lib/shortcuts'
import type { PlacedNode } from '@shared/schema'

/** "Looks good" on the open screen, on or off. It doesn't move on by itself: the arrows to the next screen are right beside it. */
export function ApproveButton({ node }: { node: PlacedNode }) {
  const approval = useApproval()
  const keys = useShortcutText()
  const noteId = useId()
  const on = approval.approved.has(node.id)
  const shortcut = keys(SHORTCUTS.approve)

  return (
    <>
      {/* On a narrow screen the bar has room for the icon only: the tooltip names the button. */}
      <Tooltip
        content={
          <>
            <span className="sm:hidden">{APPROVED_LABEL}. </span>
            {APPROVAL_NOTE}
          </>
        }
        shortcut={shortcut}
        side="top"
      >
        <Button
          type="button"
          variant="ghost"
          data-approve
          active={on}
          aria-pressed={on}
          aria-busy={approval.pending(node.id) || undefined}
          aria-describedby={noteId}
          aria-keyshortcuts={ariaKeyShortcuts(shortcut)}
          leadingIcon={menuIcon(on ? IconThumbUpFilled : IconThumbUp)}
          onClick={() => approval.toggle(node, { announce: false })}
          className="px-2 text-foreground max-sm:aspect-square max-sm:px-0"
        >
          <span className="max-sm:sr-only">{APPROVED_LABEL}</span>
        </Button>
      </Tooltip>
      {/* A tooltip isn't read out, so the note reaches screen readers as the button's description. */}
      <span id={noteId} hidden>
        {APPROVAL_NOTE}
      </span>
    </>
  )
}
