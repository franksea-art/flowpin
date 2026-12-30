import { IconCheck } from '@tabler/icons-react'
import { ActionError } from '@/components/action-error'
import { cardHeaderOf } from '@/components/canvas/find-card'
import { libraryIcon } from '@/components/library-icon'
import { Button } from '@/components/ui/button'
import { changedScreens } from '@/components/viewer/viewer-controls'
import { useAction } from '@/hooks/use-action'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { useKeptText } from '@/hooks/use-kept-text'
import { previousNumber } from '@/lib/use-previous-iteration'
import type { CanvasComment } from '@shared/api'
import { commentNodeId, hasUnsentReply } from '@shared/pins'
import { firstText, isClosed } from './comment-info'
import { CommentInput, Hint } from './comment-input'
import { editKey, replyKey } from './kept-keys'
import { useOpenNextWaiting } from './use-open-next-waiting'

const CheckIcon = libraryIcon(IconCheck)

/** A sent comment: reply, resolve, send back to the agent or reopen. */
export function SentActions({ comment }: { comment: CanvasComment }) {
  const { canvas, texts, viewerNode, viewerView, viewerOpener, openViewer } = useCanvasUi()
  const openNext = useOpenNextWaiting()
  // The draft went to the agent while it was being edited: the edit moves into the reply so it isn't lost.
  const lateEdit = texts.get(editKey(comment.id))
  const { text, change, forget } = useKeptText(
    replyKey(comment.id),
    lateEdit === firstText(comment) ? undefined : lateEdit,
  )
  const { pending, error, run } = useAction()

  const answered = comment.status === 'addressed' || comment.status === 'wontfix'
  // Someone else's thread waits for the button in any mode: the agent would read all of it, not only the reply.
  const isForeign = comment.fromRepository !== undefined
  const batch = isForeign || canvas.state?.config.sendMode !== 'instant'
  // It waits for the button even after switching to sending right away.
  const unsentReply = hasUnsentReply(comment)
  const { iteration } = canvas
  const node = iteration?.nodes.find((item) => item.id === commentNodeId(comment))
  // There's something to compare: the screen changed in the shown iteration and isn't open in a comparison yet.
  const compared =
    comment.status === 'addressed' &&
    iteration &&
    node &&
    previousNumber(canvas.flow, iteration) !== undefined &&
    changedScreens(iteration).some((item) => item.id === node.id) &&
    !(viewerNode?.id === node.id && viewerView !== 'after')
      ? node
      : undefined
  const compare = (id: string) => {
    // Under the viewer the panel thread is hidden along with the button: on exit, focus returns to the screen card.
    if (!viewerNode) return openViewer(id, cardHeaderOf(id) ?? undefined, 'changed')
    openViewer(id, viewerOpener.current ?? undefined, 'changed')
    // The button is about to disappear: the screenshots are already open side by side, so focus goes to them.
    document.querySelector<HTMLElement>('[data-viewer-scroll]')?.focus()
  }

  const resolve = async () => {
    if (await run(() => canvas.resolve(comment.id))) openNext(comment)
  }

  const reply = async () => {
    const value = text.trim()
    if (!value || pending) return
    if (await run(() => canvas.reply(comment.id, value))) {
      forget()
      texts.delete(editKey(comment.id))
    }
  }

  if (isClosed(comment)) {
    return (
      <div className="flex flex-col gap-2">
        <Button
          type="button"
          variant="tertiary"
          className="self-start"
          disabled={pending}
          onClick={() => void run(() => canvas.reopen(comment.id))}
        >
          Reopen
        </Button>
        <Hint>
          {isForeign ? 'The agent sees it after you click “Send to agent”.' : 'The comment goes back to the agent right away.'}
        </Hint>
        <ActionError message={error} />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-2">
      <CommentInput
        label={answered ? 'What’s still wrong' : 'Reply to the agent'}
        placeholder={answered ? 'What’s still wrong? Write it to send this back to the agent' : 'Reply to the agent'}
        sendLabel={batch ? 'Add reply' : answered ? 'Send back to agent' : 'Reply'}
        value={text}
        onChange={change}
        onSubmit={() => void reply()}
        pending={pending}
        leftSlot={
          <>
            <Button
              type="button"
              variant={answered ? 'secondary' : 'tertiary'}
              leadingIcon={CheckIcon}
              disabled={pending}
              onClick={() => void resolve()}
            >
              Resolve
            </Button>
            {compared && (
              <Button
                type="button"
                variant="tertiary"
                aria-label={`Compare screen “${compared.title}” with the previous iteration`}
                onClick={() => compare(compared.id)}
              >
                Compare
              </Button>
            )}
          </>
        }
      />
      <Hint>
        {unsentReply
          ? 'A reply here isn’t sent yet: click “Send to agent”. If you resolve the comment now, the agent won’t get it.'
          : batch && text.trim() !== '' && 'Your reply goes out when you click “Send to agent”.'}
      </Hint>
      <ActionError message={error} />
    </div>
  )
}
