import { IconArrowLeft, IconCurrentLocation } from '@tabler/icons-react'
import { VERSION_LABEL } from '@/components/canvas/screen-version'
import { Heading } from '@/components/heading'
import { IconButton } from '@/components/icon-button'
import { libraryIcon } from '@/components/library-icon'
import { Scroll } from '@/components/scroll'
import { Button } from '@/components/ui/button'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { isShared } from '@/lib/api'
import { typeClass } from '@/lib/type-scale'
import { cn } from '@/lib/utils'
import { commentNodeId, hasUnsent, isHeld } from '@shared/pins'
import type { CanvasComment } from '@shared/api'
import { commentNumber, kindLabel, placeLabel } from './comment-info'
import { DraftActions } from './draft-actions'
import { PinMark } from './pin'
import { SentActions } from './sent-actions'
import { StatusLabel } from './status-label'
import { ThreadMessages } from './thread-messages'

const BackIcon = libraryIcon(IconArrowLeft)

export function Thread({ comment, onBack }: { comment: CanvasComment; onBack: () => void }) {
  const { canvas, viewerNode, selectComment } = useCanvasUi()
  const nodes = canvas.iteration?.nodes ?? []
  const nodeId = commentNodeId(comment)
  const node = nodes.find((item) => item.id === nodeId)
  const onCanvas = node !== undefined
  const theme = node?.assetDark && comment.context.theme
  const draft = comment.status === 'draft'
  const batch = canvas.state?.config.sendMode !== 'instant'
  // The number belongs to the agent’s answer. A comment sent back to the agent still has it, but it’s out of date there.
  const settled = comment.status !== 'open' && comment.status !== 'acknowledged' && !hasUnsent(comment)

  return (
    <article aria-labelledby={`thread-${comment.id}`} className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="flex shrink-0 items-center justify-between px-2 pt-1 pb-1">
        <Button type="button" variant="ghost" leadingIcon={BackIcon} onClick={onBack}>
          All comments
        </Button>
        {onCanvas && !viewerNode && (
          <IconButton label="Show on canvas" onClick={() => selectComment(comment, 'list')}>
            <IconCurrentLocation />
          </IconButton>
        )}
      </div>

      <Scroll className="min-h-24">
        <div className="flex flex-col gap-4 px-4 pt-2 pb-4">
          <header className="flex items-start gap-3">
            <PinMark comment={comment} />
            <div className="min-w-0">
              <Heading
                as="h3"
                variant="default"
                id={`thread-${comment.id}`}
                data-thread-title
                tabIndex={-1}
                className="wrap-break-word outline-hidden"
              >
                <span className="sr-only">{`Comment ${commentNumber(comment)}: `}</span>
                {placeLabel(comment, nodes)}
              </Heading>
              <p
                className={cn(
                  'mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-muted-foreground',
                  typeClass('caption'),
                )}
              >
                <StatusLabel comment={comment} />
                {((draft && batch) || isHeld(comment)) && <span>The agent sees it after you send</span>}
                {!draft && <span>{kindLabel(comment.kind)}</span>}
                {theme && <span>{VERSION_LABEL[theme]}</span>}
                {comment.fixedInIteration !== undefined && settled && <span>in iteration {comment.fixedInIteration}</span>}
              </p>
              {nodeId !== undefined && !onCanvas && (
                <p className={cn('mt-1 text-pretty text-muted-foreground', typeClass('caption'))}>
                  This screen is no longer in the iteration, so its pin isn’t on the canvas.
                </p>
              )}
            </div>
          </header>
          {draft ? <DraftActions comment={comment} /> : <ThreadMessages comment={comment} />}
        </div>
      </Scroll>

      {!draft && !isShared && (
        <div className="shrink-0 p-2">
          <SentActions comment={comment} />
        </div>
      )}
    </article>
  )
}
