import { IconAlertCircle, IconHistory, IconPencil, IconPlugConnectedX, IconSend, type Icon } from '@tabler/icons-react'
import type { ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { cardHeaderOf } from '@/components/canvas/find-card'
import { ConfirmDelete } from '@/components/confirm-delete'
import { CopyButton } from '@/components/copy-button'
import { Plaque } from '@/components/plaque'
import { Button } from '@/components/ui/button'
import { changedScreens } from '@/components/viewer/viewer-controls'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { NEW_COMMENT_TEXT } from '@/hooks/use-draft'
import { useMediaQuery, WIDE_HEADER } from '@/hooks/use-media-query'
import { typeClass } from '@/lib/type-scale'
import { previousNumber } from '@/lib/use-previous-iteration'
import { cn } from '@/lib/utils'
import { AgentStatus } from './agent-status'
import { DoneNote } from './done-note'

const COLUMN = 'flex w-full flex-col items-center gap-2 empty:absolute'
// In the viewer the stack sits above the comments at their full width; on a narrow window, between the screenshot and them.
const VIEWER_COLUMN = 'mx-3 mb-2 flex flex-col gap-2 empty:absolute sm:m-0'

/** The stack under the top row: things that concern the whole canvas, not a single action. */
export function Notices() {
  const { panels } = useCanvasUi()
  const wide = useMediaQuery(WIDE_HEADER)
  const { top, left } = panels.covered
  // With a panel over the canvas, persistent notices would land on its tabs. Close the panel and they're back.
  const overlaid = !panels.docked && (panels.flows || panels.comments)

  return (
    <div
      style={{ top, left, right: panels.coveredRight }}
      // On a narrow screen the panel covers the whole canvas, but the send result and errors are needed at once: the stack sits above it.
      className="pointer-events-none absolute z-30 flex flex-col items-center gap-2 px-3 pt-2 lg:z-10 lg:px-2"
    >
      {/* The agent plaque only fits in the header on a wide window. */}
      {!(panels.docked && wide) && !overlaid && <AgentStatus />}
      <NoticeStack column={COLUMN} overlaid={overlaid} />
      {/* Last in the stack: it comes and goes under the notices without moving them. */}
      <DoneNote place="canvas" className="w-full empty:absolute" />
    </div>
  )
}

/** The viewer covers the whole canvas: the send result, a new iteration and errors are needed here too. */
export function ViewerNotices() {
  return (
    <>
      <AgentStatus className="mx-3 mb-2 sm:m-0" />
      <NoticeStack column={VIEWER_COLUMN} viewer />
    </>
  )
}

interface NoticeStackProps {
  column: string
  overlaid?: boolean
  /** The viewer leaves out what leads back to the canvas: the older iteration and an unsaved comment on another screen. */
  viewer?: boolean
}

function NoticeStack({ column, overlaid = false, viewer = false }: NoticeStackProps) {
  const { canvas, reported, report, sendResult, setSendResult } = useCanvasUi()
  const { online, status, error, flow, iteration, isLatest, retry } = canvas
  const onCanvas = !viewer && !overlaid

  return (
    <>
      <div role="status" className={column}>
        {!online && !overlaid && (
          <Notice icon={IconPlugConnectedX}>
            Lost connection to the Flowpin server. Reconnecting automatically; you’re seeing the last data that loaded.
          </Notice>
        )}
        {sendResult && (
          <Notice
            icon={IconSend}
            action={
              <Button type="button" variant="tertiary" onClick={() => setSendResult(undefined)}>
                Got it
              </Button>
            }
          >
            {sendResult}
          </Notice>
        )}
        <FreshNotice />
        {flow && iteration && !isLatest && onCanvas && (
          <Notice
            icon={IconHistory}
            action={
              <Button type="button" variant="tertiary" onClick={() => canvas.selectIteration(flow.latestIteration)}>
                Go to latest
              </Button>
            }
          >
            You’re looking at iteration {iteration.iteration}. The latest is {flow.latestIteration}. Pins can only go on the latest one.
          </Notice>
        )}
        {onCanvas && <HiddenDraftNotice />}
      </div>
      <div role="alert" className={column}>
        {status === 'unauthorized' && (
          <Notice icon={IconAlertCircle} error>
            Your access to the server has expired. Open the canvas from a new link: the agent can give you one, or run flowpin serve.
          </Notice>
        )}
        {status === 'failed' && (
          <Notice
            icon={IconAlertCircle}
            error
            action={
              <Button type="button" variant="tertiary" onClick={retry}>
                Try again
              </Button>
            }
          >
            Couldn’t load the latest data. {error}
          </Notice>
        )}
        {reported && (
          <Notice
            icon={IconAlertCircle}
            error
            action={
              <Button type="button" variant="tertiary" onClick={() => report(undefined)}>
                Got it
              </Button>
            }
          >
            {reported}
          </Notice>
        )}
      </div>
    </>
  )
}

/** The agent published an iteration while the canvas was open: the canvas itself switches to it silently. */
function FreshNotice() {
  const { canvas, fresh, closeFresh, openViewer } = useCanvasUi()
  if (!fresh) return null
  const { flow, iteration } = canvas
  const fixed = canvas.everyComment.filter((comment) => comment.fixedInIteration === fresh.number).length
  const comparable =
    iteration?.iteration === fresh.number && previousNumber(flow, iteration) !== undefined
      ? changedScreens(iteration)
      : []

  const compare = () => {
    const [start] = comparable
    closeFresh()
    if (start) openViewer(start.id, cardHeaderOf(start.id) ?? undefined, 'changed')
  }

  return (
    <Notice
      icon={IconHistory}
      action={
        <>
          {comparable.length > 0 && (
            <Button type="button" variant="tertiary" onClick={compare}>
              Compare
            </Button>
          )}
          <Button type="button" variant="tertiary" onClick={closeFresh}>
            Got it
          </Button>
        </>
      }
    >
      {`Iteration ${fresh.number} is ready.${fixed > 0 ? ` Fixed: ${fixed}.` : ''}`}
    </Notice>
  )
}

/** A typed comment has nowhere to show: its screen is collapsed or gone, or another flow is open. The text isn't lost. */
function HiddenDraftNotice() {
  const { canvas, draft: controls, draftPlace, texts, showNode, panels, selectComment } = useCanvasUi()
  const { draft } = controls
  const text = texts.get(NEW_COMMENT_TEXT)?.trim()
  if (!draft || draftPlace || !text) return null

  const sameFlow = canvas.flow?.flowId === draft.flowId
  const exists = canvas.state?.flows.some((flow) => flow.flowId === draft.flowId)
  const gone = sameFlow && canvas.isLatest && !canvas.iteration?.nodes.some((node) => node.id === draft.nodeId)

  const back = () => {
    if (!sameFlow) canvas.selectFlow(draft.flowId)
    else if (!canvas.isLatest && canvas.flow) canvas.selectIteration(canvas.flow.latestIteration)
    else if (!draft.inPanel) showNode(draft.nodeId)
    else {
      // The field and the free canvas width are needed right away: focus and the screen move to them.
      flushSync(() => {
        selectComment(undefined)
        canvas.selectNode(draft.nodeId)
        panels.set('comments', true)
      })
      showNode(draft.nodeId)
      document.querySelector<HTMLElement>('[data-new-comment] textarea')?.focus()
    }
  }

  return (
    <Notice
      icon={IconPencil}
      action={
        <>
          {exists && !gone && (
            <Button type="button" variant="tertiary" onClick={back}>
              Go back
            </Button>
          )}
          <CopyButton text={text} label="Copy text" />
          <ConfirmDelete
            title="Delete unsaved comment?"
            description="You won’t be able to get the text back."
            onConfirm={controls.discard}
          >
            <Button type="button" variant="tertiary">
              Delete
            </Button>
          </ConfirmDelete>
        </>
      }
    >
      <p>
        {gone
          ? `Screen “${draft.nodeTitle}” isn’t in the new iteration, and your comment on it wasn’t saved.`
          : `Your comment on screen “${draft.nodeTitle}”${sameFlow ? '' : ` in flow “${draft.flowTitle}”`} isn’t saved.`}
      </p>
      {/* The text itself, to select it if copying fails. */}
      <p
        role="region"
        tabIndex={0}
        aria-label="Unsaved comment text"
        className="mt-1 max-h-32 overflow-y-auto whitespace-pre-wrap text-muted-foreground focus-inset"
      >
        {text}
      </p>
    </Notice>
  )
}

interface NoticeProps {
  icon: Icon
  error?: boolean
  action?: ReactNode
  children: ReactNode
}

function Notice({ icon: Glyph, error = false, action, children }: NoticeProps) {
  return (
    <Plaque
      className={cn(
        'pointer-events-auto flex max-w-md flex-wrap items-center gap-x-3 gap-y-2 p-2 pl-3',
        typeClass('caption'),
      )}
    >
      <div className="flex min-w-0 flex-1 basis-56 items-start gap-2 py-1">
        <Glyph
          aria-hidden
          size={14}
          stroke={1.5}
          className={cn('mt-px shrink-0', error ? 'text-error-text' : 'text-muted-foreground')}
        />
        <div className="min-w-0 text-pretty wrap-break-word">{children}</div>
      </div>
      {action && <div className="flex flex-wrap gap-2">{action}</div>}
    </Plaque>
  )
}
