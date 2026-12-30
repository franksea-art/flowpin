import { useId, type KeyboardEvent, type MouseEvent, type ReactNode, type Ref } from 'react'
import { Button } from '@/components/ui/button'
import { InputMessage } from '@/components/ui/input-message'
import { Tooltip } from '@/components/ui/tooltip'
import { useMediaQuery } from '@/hooks/use-media-query'
import { useTouchPrimary } from '@/hooks/use-touch-primary'
import { Elevated } from '@/lib/elevated'
import { useShape } from '@/lib/shape-context'
import { typeClass } from '@/lib/type-scale'
import { cn } from '@/lib/utils'
import { TEXT_LIMIT } from '@shared/api'

interface CommentInputProps {
  ref?: Ref<HTMLDivElement>
  label: string
  placeholder?: string
  sendLabel: string
  value: string
  onChange: (value: string) => void
  onSubmit: () => void
  pending: boolean
  autoFocus?: boolean
  /** Inside the frame, above the text: what the comment is about. */
  header?: ReactNode
  leftSlot?: ReactNode
  rightSlot?: ReactNode
}

/**
 * A field for text to the agent: Enter submits, Shift + Enter adds a line. With an on-screen keyboard, only the button submits.
 * The library field only types and hears Enter. Its row with the arrow button is hidden: a comment or a reply often waits
 * for “Send to agent”, so the button says what happens, and the row is ours so that it can wrap in a narrow column.
 */
export function CommentInput({
  ref,
  label,
  placeholder,
  sendLabel,
  value,
  onChange,
  onSubmit,
  pending,
  autoFocus,
  header,
  leftSlot,
  rightSlot,
}: CommentInputProps) {
  const touch = useTouchPrimary()
  const low = useMediaQuery('(max-height: 40rem)')
  const shape = useShape()
  const hintId = useId()
  const hint = `Enter to ${sendLabel.toLowerCase()}, Shift + Enter for a new line`

  // The library always submits on Enter, and on-screen keyboards have no Shift + Enter, so there Enter never reaches it.
  const keepEnter = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!touch || event.key !== 'Enter' || event.metaKey || event.ctrlKey) return
    if (event.target instanceof HTMLTextAreaElement) event.stopPropagation()
  }

  // The library puts the caret in the text on a click beside it; the frame around it is ours and does the same.
  const caretOnClick = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target instanceof Element && event.target.closest('button, a, textarea')) return
    event.preventDefault()
    focusField(event.currentTarget)
  }

  const submit = (
    <Button
      type="button"
      variant="primary"
      loading={pending}
      disabled={value.trim() === ''}
      onClick={(event) => {
        // Saving disables the button. Focus waits in the text, where the error is fixed or the next comment is typed,
        // and where the form looks for it when it closes. A finger gets no keyboard popping up for it.
        if (!touch) focusField(event.currentTarget.closest<HTMLElement>('[data-comment-input]'))
        onSubmit()
      }}
    >
      {sendLabel}
    </Button>
  )

  return (
    <>
      <Elevated
        ref={ref}
        offset={1}
        shadowLevel={1}
        data-comment-input
        onMouseDown={caretOnClick}
        className={cn(
          'flex flex-col gap-1 p-2 ring-1 ring-input transition-shadow duration-80 has-[textarea:focus-visible]:ring-ring',
          shape.container,
        )}
      >
        {header}
        <InputMessage
          onKeyDownCapture={keepEnter}
          maxRows={low ? 3 : undefined}
          value={value}
          onValueChange={onChange}
          onSend={onSubmit}
          placeholder={placeholder}
          aria-busy={pending}
          textareaProps={{
            'aria-label': label,
            'aria-describedby': touch ? undefined : hintId,
            maxLength: TEXT_LIMIT,
            readOnly: pending,
            autoFocus,
          }}
          // The frame is ours: the library's own surface would draw a second one inside it.
          style={{ padding: 0, background: 'none', boxShadow: 'none' }}
          className="[&>div:has(button)]:hidden"
        />
        <div className="flex flex-wrap items-center gap-2">
          {leftSlot && <div className="flex min-w-0 flex-wrap items-center gap-1.5">{leftSlot}</div>}
          <div className="ms-auto flex shrink-0 items-center gap-1.5">
            {rightSlot}
            {touch ? submit : <Tooltip content={hint}>{submit}</Tooltip>}
          </div>
        </div>
      </Elevated>
      {!touch && (
        <span id={hintId} className="sr-only">
          {hint}
        </span>
      )}
      {/* The browser cuts long pasted text silently. */}
      <Hint>
        {value.length >= TEXT_LIMIT &&
          `Only ${TEXT_LIMIT.toLocaleString('en-US')} characters fit. Write the rest separately.`}
      </Hint>
    </>
  )
}

/** A hint under the field. It stays on the page while empty, so the screen reader notices text when it appears. */
export function Hint({ children }: { children: ReactNode }) {
  return (
    <p role="status" className={cn('text-pretty text-muted-foreground empty:absolute', typeClass('caption'))}>
      {children}
    </p>
  )
}

export function focusField(root: HTMLElement | null): void {
  root?.querySelector('textarea')?.focus({ preventScroll: true })
}
