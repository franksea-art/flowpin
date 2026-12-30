import { ActionError } from '@/components/action-error'
import { ConfirmDelete } from '@/components/confirm-delete'
import { formatDate } from '@/components/format'
import { Heading } from '@/components/heading'
import { Button } from '@/components/ui/button'
import { useAction } from '@/hooks/use-action'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { isShared } from '@/lib/api'
import { typeClass } from '@/lib/type-scale'
import { cn } from '@/lib/utils'
import type { CanvasComment } from '@shared/api'

/**
 * Whoever reads the shared file didn't write the comments: "You" would be untrue, and the agent's name would mean nothing.
 * A comment that came with the repository isn't yours either.
 */
function authorName({ author, name }: CanvasComment['thread'][number], fromRepository: boolean): string {
  if (author === 'human') return isShared || fromRepository ? 'Reviewer' : 'You'
  return isShared ? 'Developer' : (name ?? 'Agent')
}

export function ThreadMessages({ comment }: { comment: CanvasComment }) {
  const { canvas } = useCanvasUi()
  const { pending, error, run } = useAction()
  const unsent = comment.thread.filter((message) => message.unsent).length
  // The server deletes all unsent replies in the thread at once, and the button says so.
  const deleteLabel = unsent > 1 ? `Delete unsent replies (${unsent})` : 'Delete unsent reply'

  return (
    <div className="flex flex-col gap-3">
      <ol aria-label="Conversation" className="flex flex-col gap-4">
        {comment.thread.map((message, i) => (
          <li key={i} className="flex flex-col gap-1">
            <p className={cn('flex flex-wrap items-baseline gap-x-2 text-muted-foreground', typeClass('caption'))}>
              <Heading as="span" size="caption" variant="default" className="text-foreground">
                {authorName(message, comment.fromRepository !== undefined)}
              </Heading>
              <time dateTime={message.at}>{formatDate(message.at)}</time>
              {message.unsent && <span>· not sent</span>}
            </p>
            <p className={cn('whitespace-pre-wrap wrap-break-word', typeClass('body'))}>{message.text}</p>
          </li>
        ))}
      </ol>
      {unsent > 0 && (
        <ConfirmDelete
          title={unsent > 1 ? 'Delete unsent replies?' : 'Delete unsent reply?'}
          description={`The agent hasn’t seen ${unsent > 1 ? 'them' : 'it'} yet. You won’t be able to get the text back.`}
          onConfirm={() => void run(() => canvas.deleteUnsentReply(comment.id))}
        >
          <Button type="button" variant="tertiary" className="self-start" disabled={pending}>
            {deleteLabel}
          </Button>
        </ConfirmDelete>
      )}
      <ActionError message={error} />
    </div>
  )
}
