import { IconCheck, IconMessageCircle, IconX } from '@tabler/icons-react'
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { ActionError } from '@/components/action-error'
import { nodeIcon } from '@/components/canvas/node-labels'
import { Segmented } from '@/components/segmented'
import { Button } from '@/components/ui/button'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { NEW_COMMENT_TEXT, nodeTarget } from '@/hooks/use-draft'
import { useDraftForm } from '@/hooks/use-draft-form'
import { isShared } from '@/lib/api'
import { Elevated } from '@/lib/elevated'
import { useShape } from '@/lib/shape-context'
import { useSize } from '@/lib/size-context'
import { typeClass } from '@/lib/type-scale'
import { cn } from '@/lib/utils'
import type { CommentKind, PlacedNode } from '@shared/schema'
import { KIND_OPTIONS, kindPrompt } from './comment-info'
import { CommentInput, focusField, Hint } from './comment-input'

/** In Play the field folds into one line: the screen keeps the room, and the keys work again once it's left. */
export interface Fold {
  label: string
  /** Next to the folded line. */
  beside?: ReactNode
  /** The field folded after saving or on Esc: focus goes back to the step, where the keys are. */
  onFold: () => void
}

/** The field under the list: a comment on the whole selected screen. When you can't write, a hint on what to do replaces it. */
export function NewCommentField({ node, fold }: { node?: PlacedNode; fold?: Fold }) {
  const { canvas, draft, draftPlace, texts } = useCanvasUi()
  const unfinished = draft.draft && draftPlace !== 'panel' && texts.get(NEW_COMMENT_TEXT)?.trim()

  if (isShared) return null
  if (!canvas.canComment) return <Note>You can only write new comments on the latest iteration.</Note>
  if (!node) return <Note>To comment on a whole screen, pick it in the screen list or open it on the canvas.</Note>
  if (unfinished) {
    const title = draft.draft?.nodeTitle
    // Play covers the canvas, where that comment waits.
    if (fold) return <Note>Your comment on “{title}” isn’t finished. Leave Play to finish it.</Note>
    return <Note>Finish your comment on screen “{title}” first.</Note>
  }
  return <Field key={`${canvas.flow?.flowId}/${node.id}`} node={node} fold={fold} />
}

function Note({ children }: { children: ReactNode }) {
  return (
    <p className={cn('shrink-0 border-t px-4 py-3 text-pretty text-muted-foreground', typeClass('caption'))}>{children}</p>
  )
}

function Field({ node, fold }: { node: PlacedNode; fold?: Fold }) {
  const { draft: controls, draftPlace, startComment, texts, viewerNode } = useCanvasUi()
  const { draft, nudges, setKind } = controls
  const form = useDraftForm()
  const field = useRef<HTMLDivElement>(null)
  const [nextKind, setNextKind] = useState<CommentKind>('change')
  const [unfolded, setUnfolded] = useState(false)
  const [added, setAdded] = useState(false)
  const writing = draftPlace === 'panel' && draft !== undefined
  const kind = writing ? draft.kind : nextKind
  const question = node.kind === 'decision'
  // Typed text keeps the field open, so it isn't overlooked.
  const open = !fold || unfolded || form.filled || form.pending

  useEffect(() => {
    if (writing && nudges > 0) focusField(field.current)
  }, [writing, nudges])

  // The caret goes straight into the text. Focused within the tap itself, or a phone doesn't show its keyboard.
  const unfold = () => {
    flushSync(() => setUnfolded(true))
    focusField(field.current)
  }

  const folds = () => {
    setUnfolded(false)
    fold?.onFold()
  }

  const submit = async () => {
    if (!form.filled) return
    await form.save()
    // Saved, the kept text is gone. After an error it stays, with the error under the field.
    if (!fold || texts.get(NEW_COMMENT_TEXT)?.trim()) return
    setAdded(true)
    folds()
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!fold || event.nativeEvent.isComposing) return
    if (event.key === 'Tab') {
      // Left with the keyboard, the empty field folds. A click beside it leaves it open: folding would move the ways
      // out from under the pointer. The next step folds it anyway.
      const box = event.currentTarget
      requestAnimationFrame(() => {
        if (!box.contains(document.activeElement)) setUnfolded(false)
      })
    }
    // Esc in the field stays with it and doesn't leave Play: typed text asks to be saved or canceled, an empty field folds.
    if (event.key !== 'Escape') return
    // Play hears Esc on the document, after the field has folded and its text box is gone: it must not hear it at all.
    event.stopPropagation()
    if (form.filled) return controls.nudge()
    controls.dropEmpty()
    folds()
  }

  const change = (value: string) => {
    setAdded(false)
    if (!writing) {
      const busy = Boolean(texts.get(NEW_COMMENT_TEXT)?.trim())
      startComment(node, nodeTarget(node), { kind: nextKind, inPanel: true })
      // Another comment isn't finished: it will ask to be finished, and its text must not be overwritten.
      if (busy) return
    }
    form.change(value)
  }

  // Keyed, so it stays mounted while the field folds as the comment is saved: a fresh region would say nothing.
  const status = fold && (
    <span key="added" role="status" className="sr-only">
      {added && (form.instant ? 'Comment sent to the agent.' : 'Comment added to drafts.')}
    </span>
  )

  if (!open) {
    const done = form.instant ? 'Sent. Add another…' : 'Added to drafts. Add another…'
    return (
      <div data-new-comment className="flex shrink-0 items-center gap-1 p-2">
        <Folded
          label={added ? done : (fold?.label ?? '')}
          added={added}
          onOpen={unfold}
        />
        {fold?.beside}
        {status}
      </div>
    )
  }

  return (
    <div data-new-comment className="flex shrink-0 flex-col gap-2 p-2" onKeyDown={onKeyDown}>
      <CommentInput
        ref={field}
        label={`Comment on the ${question ? 'question' : 'whole screen'}: ${node.title}`}
        placeholder={kindPrompt(kind, question ? 'spot' : 'screen')}
        sendLabel={form.instant ? 'Send' : 'Add'}
        value={form.text}
        onChange={change}
        onSubmit={() => void submit()}
        pending={form.pending}
        header={<ScreenChip node={node} removable={!viewerNode && !fold} />}
        leftSlot={
          <Segmented
            label="Comment type"
            variant="solid"
            value={kind}
            options={KIND_OPTIONS}
            onChange={writing ? setKind : setNextKind}
          />
        }
        rightSlot={
          writing && (
            <Button
              type="button"
              variant="ghost"
              className="px-2"
              onClick={() => {
                form.cancel()
                focusField(field.current)
              }}
            >
              Cancel
            </Button>
          )
        }
      />
      {writing && form.moved && (
        <Hint>A new iteration came out while you were writing, and this screen changed. Check that the comment is still needed.</Hint>
      )}
      <Hint>{writing && form.themeNote}</Hint>
      <Hint>{form.unfinished && 'Save or cancel this comment first.'}</Hint>
      <ActionError message={form.error} />
      {status}
    </div>
  )
}

/** The field folded into one line that looks like it. A click, a tap or Tab opens it. */
function Folded({ label, added, onOpen }: { label: string; added: boolean; onOpen: () => void }) {
  const shape = useShape()
  const size = useSize()
  const Glyph = added ? IconCheck : IconMessageCircle
  return (
    <Elevated offset={1} shadowLevel={1} className={cn('flex min-w-0 flex-1 ring-1 ring-input', shape.container)}>
      <button
        type="button"
        onClick={onOpen}
        onFocus={onOpen}
        className={cn(
          'flex w-full min-w-0 cursor-text items-center gap-2 px-3 text-left text-muted-foreground hover:text-foreground',
          size.control,
          size.text,
          shape.container,
        )}
      >
        <Glyph aria-hidden size={size.icon} stroke={1.5} className="shrink-0" />
        <span className="min-w-0 truncate">{label}</span>
      </button>
    </Elevated>
  )
}

/** removable: a cross that deselects the screen, where picking another one is a click away. */
function ScreenChip({ node, removable }: { node: PlacedNode; removable: boolean }) {
  const { canvas, draft } = useCanvasUi()
  const shape = useShape()
  const Glyph = nodeIcon(node)
  return (
    <span
      className={cn(
        'flex h-6 max-w-full items-center gap-1 self-start bg-active ps-2 text-foreground',
        !removable && 'pe-2',
        shape.item,
        typeClass('caption'),
      )}
    >
      <Glyph aria-hidden size={12} stroke={1.5} className="shrink-0 text-muted-foreground" />
      <span className="min-w-0 truncate" title={node.title}>
        {node.title}
      </span>
      {removable && (
        <button
          type="button"
          aria-label={`Deselect ${node.title}`}
          onClick={(event) => {
            // The field is about to disappear along with this button.
            event.currentTarget.closest<HTMLElement>('[data-comment-browser]')?.focus()
            draft.dropEmpty()
            canvas.selectNode(undefined)
          }}
          // The cross is as tall as the chip; its hit area is wider, and wider still for a finger.
          className={cn(
            'relative flex size-6 shrink-0 cursor-pointer items-center justify-center text-muted-foreground after:absolute after:-inset-0.5 hover:bg-hover hover:text-foreground pointer-coarse:after:-inset-1.5',
            shape.item,
          )}
        >
          <IconX aria-hidden size={12} stroke={1.5} />
        </button>
      )}
    </span>
  )
}
