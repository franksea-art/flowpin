import { IconChevronDown, IconSend } from '@tabler/icons-react'
import { countOf } from '@/components/format'
import { IconButton } from '@/components/icon-button'
import { libraryIcon } from '@/components/library-icon'
import { DropdownContent, DropdownLabel, DropdownMenu, DropdownTrigger } from '@/components/ui/dropdown'
import { MenuItem } from '@/components/ui/menu-item'
import { useAction } from '@/hooks/use-action'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { typeClass } from '@/lib/type-scale'
import { cn } from '@/lib/utils'
import type { SendMode } from '@shared/schema'
import { CountedButton } from './counted-button'

const SendIcon = libraryIcon(IconSend)
const MODES: readonly { mode: SendMode; label: string }[] = [
  { mode: 'batch', label: 'All at once, with the button' },
  { mode: 'instant', label: 'Each one right away' },
]

/** Sending to the agent, and when comments go out: all at once with the button, or each one right away. The result shows in a notice. */
export function SendControls() {
  const { canvas, panels, setSendResult } = useCanvasUi()
  const { state, unsentCount } = canvas
  const { pending, run } = useAction('notice')
  const instant = state?.config.sendMode === 'instant'

  const send = () => {
    setSendResult(undefined)
    void run(async () => {
      const sent = await canvas.send()
      if (sent === 0) return setSendResult('Nothing to send: the agent already has everything.')
      // The agent plaque says what to do next: whether it's waiting, or the phrase for the chat.
      setSendResult(`Sent ${countOf(sent, 'comment', 'comments')}.`, true)
    })
  }
  const setMode = (mode: SendMode) => {
    if (mode === state?.config.sendMode) return
    setSendResult(undefined)
    void run(() => canvas.setSendMode(mode))
  }

  return (
    <>
      {instant && unsentCount === 0 ? (
        <span className={cn('px-2 whitespace-nowrap text-muted-foreground', typeClass('body', 'compact'))}>
          {panels.docked ? 'Sending right away' : 'Right away'}
        </span>
      ) : (
        <CountedButton
          icon={SendIcon}
          label="Send to agent"
          count={unsentCount}
          spoken={`Send to agent, ${countOf(unsentCount, 'comment', 'comments')}`}
          // With nothing to send, the button doesn't compete with the others: it fills once there's something to send.
          variant={unsentCount > 0 ? 'primary' : 'ghost'}
          loading={pending}
          disabled={unsentCount === 0}
          onClick={send}
        />
      )}
      <DropdownMenu>
        <DropdownTrigger
          render={
            <IconButton label="When to send comments">
              <IconChevronDown />
            </IconButton>
          }
        />
        <DropdownContent align="end" checkedIndex={instant ? 1 : 0} className="w-56">
          <DropdownLabel>When to send</DropdownLabel>
          {MODES.map(({ mode, label }, index) => (
            <MenuItem
              key={mode}
              index={index}
              label={label}
              checked={index === (instant ? 1 : 0)}
              onSelect={() => setMode(mode)}
            />
          ))}
        </DropdownContent>
      </DropdownMenu>
    </>
  )
}
