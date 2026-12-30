import { FluidList, FluidRow } from '@/components/fluid-list'
import { formatAgo, formatDate } from '@/components/format'
import { Heading } from '@/components/heading'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { useNow } from '@/hooks/use-now'
import { typeClass } from '@/lib/type-scale'
import { cn } from '@/lib/utils'
import type { CanvasComment } from '@shared/api'
import { hasUnsentReply } from '@shared/pins'
import { commentNumber, kindLabel, newestFirst, placeLabel, rowText } from './comment-info'
import { PinMark } from './pin'
import { StatusLabel } from './status-label'

interface CommentListProps {
  comments: readonly CanvasComment[]
  label: string
  /** In the viewer for one screen, its name on every thread is redundant. */
  showPlace?: boolean
}

export function CommentList({ comments, label, showPlace = true }: CommentListProps) {
  const { canvas, selectComment } = useCanvasUi()
  const nodes = canvas.iteration?.nodes ?? []
  const now = useNow()

  return (
    <FluidList className="px-2">
      <ul aria-label={label} className="flex flex-col">
        {newestFirst(comments).map((comment, index) => {
          const at = comment.thread.at(-1)?.at
          // The status says so itself, except for a comment from the repository: there it says where the comment came from.
          const unsentReply = comment.fromRepository !== undefined && hasUnsentReply(comment)
          return (
            <li key={comment.id}>
              <FluidRow
                index={index}
                data-comment={comment.id}
                onClick={() => selectComment(comment, 'list')}
                className="items-start gap-3 p-2 text-foreground"
              >
                <PinMark comment={comment} />
                <span className="min-w-0 flex-1">
                  <span className="sr-only">{`Comment ${commentNumber(comment)}. `}</span>
                  <span className={cn('flex items-baseline gap-2', typeClass('body'))}>
                    {showPlace ? (
                      <Heading as="span" variant="default" className="min-w-0 flex-1 truncate">
                        {placeLabel(comment, nodes)}
                      </Heading>
                    ) : (
                      <span className="line-clamp-2 min-w-0 flex-1 wrap-break-word">{rowText(comment)}</span>
                    )}
                    <time
                      dateTime={at}
                      title={formatDate(at)}
                      className={cn('shrink-0 text-muted-foreground', typeClass('caption'))}
                    >
                      {formatAgo(at, now)}
                    </time>
                  </span>
                  <span className={cn('mt-0.5 flex items-center gap-2 text-muted-foreground', typeClass('caption'))}>
                    <StatusLabel comment={comment} />
                    {showPlace && <span className="min-w-0 truncate">{rowText(comment)}</span>}
                  </span>
                  {(comment.kind === 'question' || unsentReply) && (
                    <span className={cn('mt-0.5 flex flex-wrap gap-x-2 text-muted-foreground', typeClass('caption'))}>
                      {comment.kind === 'question' && <span>{kindLabel(comment.kind)}</span>}
                      {unsentReply && <span>Reply not sent</span>}
                    </span>
                  )}
                </span>
              </FluidRow>
            </li>
          )
        })}
      </ul>
    </FluidList>
  )
}
