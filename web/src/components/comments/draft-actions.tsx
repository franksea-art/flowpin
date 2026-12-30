import { useEffect, useRef, useState } from 'react'
import { ActionError } from '@/components/action-error'
import { ConfirmDelete } from '@/components/confirm-delete'
import { Segmented } from '@/components/segmented'
import { Button } from '@/components/ui/button'
import { useAction } from '@/hooks/use-action'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { useKeptText } from '@/hooks/use-kept-text'
import { typeClass } from '@/lib/type-scale'
import { cn } from '@/lib/utils'
import type { Comment, CommentKind } from '@shared/schema'
import { firstText, KIND_OPTIONS } from './comment-info'
import { CommentInput } from './comment-input'
import { editKey } from './kept-keys'

/** A draft: the agent hasn't seen it yet, so its text and type can change and the comment can be deleted. */
export function DraftActions({ comment }: { comment: Comment }) {
  const { canvas, texts } = useCanvasUi()
  const saved = firstText(comment)
  const key = editKey(comment.id)
  const { text, change, forget } = useKeptText(key, saved)
  const { pending, error, run } = useAction()
  const [editing, setEditing] = useState(() => texts.has(key))
  const editButton = useRef<HTMLButtonElement>(null)

  const wasEditing = useRef(editing)

  useEffect(() => {
    if (wasEditing.current && !editing) editButton.current?.focus()
    wasEditing.current = editing
  }, [editing])

  const stop = () => {
    setEditing(false)
    forget()
  }
  const save = async () => {
    const value = text.trim()
    if (!value || pending) return
    if (value === saved || (await run(() => canvas.editDraft(comment.id, { text: value })))) stop()
  }
  const setKind = (kind: CommentKind) => void run(() => canvas.editDraft(comment.id, { kind }))

  return (
    <div className="flex flex-col gap-3">
      {editing ? (
        <CommentInput
          autoFocus
          label="Comment text"
          sendLabel="Save"
          value={text}
          onChange={change}
          onSubmit={() => void save()}
          pending={pending}
          rightSlot={
            <Button type="button" variant="ghost" className="px-2" onClick={stop}>
              Cancel
            </Button>
          }
        />
      ) : (
        <p className={cn('whitespace-pre-wrap wrap-break-word', typeClass('body'))}>{saved}</p>
      )}

      <Segmented
        label="Comment type"
        variant="solid"
        value={comment.kind}
        options={KIND_OPTIONS}
        onChange={setKind}
        disabled={pending}
      />

      {!editing && (
        <div className="flex gap-2">
          <Button
            ref={editButton}
            type="button"
            variant="tertiary"
            onClick={() => {
              change(saved)
              setEditing(true)
            }}
          >
            Edit
          </Button>
          <ConfirmDelete
            title="Delete draft?"
            description="The agent hasn’t seen it yet. You won’t be able to get the text back."
            onConfirm={() =>
              void run(async () => {
                await canvas.deleteDraft(comment.id)
                forget()
              })
            }
          >
            <Button type="button" variant="tertiary" disabled={pending}>
              Delete
            </Button>
          </ConfirmDelete>
        </div>
      )}
      <ActionError message={error} />
    </div>
  )
}
