import { IconPlus } from '@tabler/icons-react'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { ActionError } from '@/components/action-error'
import { Popover } from '@/components/popover'
import { Segmented } from '@/components/segmented'
import { Button } from '@/components/ui/button'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { useDraftForm } from '@/hooks/use-draft-form'
import { cn } from '@/lib/utils'
import { KIND_OPTIONS, kindPrompt } from './comment-info'
import { CommentInput, focusField, Hint } from './comment-input'

const GAP = 8

/** A new pin and the form beside it. Once text is typed, only "Cancel" or saving closes it. */
export function CommentComposer({ className, style }: { className?: string; style?: CSSProperties }) {
  const { draft: controls, panels, viewerNode } = useCanvasUi()
  const { draft, nudges } = controls
  const target = draft?.target
  const form = useDraftForm()
  const pin = useRef<HTMLSpanElement>(null)
  const field = useRef<HTMLDivElement>(null)
  const [opener] = useState(() => document.activeElement)

  // A click on the image takes focus there: both when the point moved and when the text has to be finished first.
  useEffect(() => focusField(field.current), [target, nudges])

  // A layout effect: its cleanup runs before the form is removed, while it's still clear whether focus was inside.
  useLayoutEffect(() => {
    return () => {
      if (field.current?.contains(document.activeElement) && opener instanceof HTMLElement) {
        opener.focus({ preventScroll: true })
      }
    }
  }, [opener])

  if (!draft) return null

  const { top, right, bottom, left } = viewerNode ? panels.viewerCovered : panels.covered
  return (
    <>
      <span
        ref={pin}
        className={cn(
          'inline-flex size-7 shrink-0 items-center justify-center rounded-full border-2 border-current bg-status-draft text-status-draft-foreground',
          className,
        )}
        style={style}
      >
        <IconPlus aria-hidden size={16} stroke={2} />
      </span>
      <Popover
        open
        onOpenChange={(_, details) => {
          details.cancel()
          if (details.reason !== 'escape-key') return
          if (form.filled) controls.nudge()
          else form.cancel()
        }}
        data-composer
        label={`New comment: ${draft.nodeTitle}`}
        anchor={pin}
        side="right"
        sideOffset={GAP}
        sticky
        collisionPadding={{
          top: top + GAP,
          right: Math.max(right, GAP) + GAP,
          bottom: Math.max(bottom, GAP) + GAP,
          left: Math.max(left, GAP) + GAP,
        }}
        initialFocus={() => field.current?.querySelector('textarea') ?? true}
        finalFocus={false}
        className="flex w-80 flex-col gap-2 p-2"
      >
        <CommentInput
          ref={field}
          label="Comment text"
          placeholder={kindPrompt(draft.kind, 'spot')}
          sendLabel={form.instant ? 'Send' : 'Add'}
          value={form.text}
          onChange={form.change}
          onSubmit={() => void form.save()}
          pending={form.pending}
          leftSlot={
            <Segmented
              label="Comment type"
              variant="solid"
              value={draft.kind}
              options={KIND_OPTIONS}
              onChange={controls.setKind}
            />
          }
          rightSlot={
            <Button type="button" variant="ghost" className="px-2" onClick={form.cancel}>
              Cancel
            </Button>
          }
        />
        {form.moved && (
          <Hint>
            A new iteration came out while you were writing, and this screen changed. Check that the{' '}
            {target?.type === 'area' ? 'area' : 'pin'} is where you want it.
          </Hint>
        )}
        <Hint>{form.themeNote}</Hint>
        <Hint>{form.unfinished && 'Save or cancel this comment first.'}</Hint>
        <ActionError message={form.error} />
      </Popover>
    </>
  )
}
