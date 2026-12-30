import { IconLoader2, IconShare } from '@tabler/icons-react'
import { useId } from 'react'
import { IconButton } from '@/components/icon-button'
import { DropdownContent, DropdownLabel, DropdownMenu, DropdownTrigger } from '@/components/ui/dropdown'
import { MenuItem } from '@/components/ui/menu-item'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import type { Share } from '@/hooks/use-share'

export const SHARE_PENDING = 'Preparing the file…'

/** A top row button. On a narrow screen the same items sit in the menu under the flow name. */
export function ShareMenu({ share }: { share: Share }) {
  return (
    <DropdownMenu>
      <DropdownTrigger
        render={
          // The button stays enabled while the file is prepared: a disabled one would lose focus. The menu items are disabled instead.
          <IconButton label={share.pending ? SHARE_PENDING : 'Share'}>
            {share.pending ? <IconLoader2 className="motion-safe:animate-spin" /> : <IconShare />}
          </IconButton>
        }
      />
      <DropdownContent align="end">
        <ShareItems share={share} firstIndex={0} />
      </DropdownContent>
    </DropdownMenu>
  )
}

/** What gets downloaded, and two items. firstIndex is the first item's position among all menu items. */
export function ShareItems({ share, firstIndex }: { share: Share; firstIndex: number }) {
  const { iteration } = useCanvasUi().canvas
  const aboutId = useId()
  const reasonId = useId()
  const reason = share.pending ? SHARE_PENDING : !share.hasSent && 'No sent comments yet.'
  return (
    <>
      <DropdownLabel className="pb-0 text-foreground">Share iteration {iteration?.iteration}</DropdownLabel>
      <DropdownLabel id={aboutId} className="pt-0.5 text-pretty">
        You’ll download a single file. It opens in a browser without internet and has no drafts in it.
      </DropdownLabel>
      <MenuItem
        index={firstIndex}
        label="Screens only"
        aria-describedby={aboutId}
        disabled={share.pending}
        onSelect={() => share.download({ comments: false })}
      />
      <MenuItem
        index={firstIndex + 1}
        label="With comments"
        aria-describedby={reason ? reasonId : aboutId}
        disabled={share.pending || !share.hasSent}
        onSelect={() => share.download({ comments: true })}
      />
      {reason && <DropdownLabel id={reasonId}>{reason}</DropdownLabel>}
    </>
  )
}
