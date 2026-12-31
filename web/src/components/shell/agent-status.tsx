import { turnOf } from '@/components/comments/comment-info'
import { CopyButton } from '@/components/copy-button'
import { Plaque } from '@/components/plaque'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { useNow } from '@/hooks/use-now'
import { isShared } from '@/lib/api'
import { typeClass } from '@/lib/type-scale'
import { cn } from '@/lib/utils'
import { agentView, type AgentState } from './agent-state'
import { useReviewCount } from './review-progress'

// The dot matches the pin color for this status: "Sent", "With the agent".
const DOT: Record<AgentState, string> = {
  untaken: 'bg-status-open',
  taken: 'bg-status-acknowledged',
  silent: 'bg-status-acknowledged',
  good: 'bg-success',
  waiting: 'bg-success',
}

/** Whose turn it is. The server only knows what the agent picked up and when it last did something, so we never say "working". */
export function AgentStatus({ className }: { className?: string }) {
  const agent = useAgentView()
  return (
    <div role="status" className={cn('shrink-0 empty:absolute', className)}>
      {agent && (
        <Plaque
          className={cn(
            'pointer-events-auto flex min-h-9 flex-wrap items-center gap-x-2 gap-y-1 py-1 pl-3',
            agent.phrase ? 'pr-1' : 'pr-3',
            typeClass('body', 'compact'),
          )}
        >
          <span aria-hidden className={cn('size-1.5 shrink-0 rounded-full', DOT[agent.state])} />
          <span className="whitespace-nowrap">{agent.text}</span>
          {/* The key: "Copied" said about one phrase must not stay on the button for the next one. */}
          {agent.phrase && (
            <CopyButton key={agent.phrase} text={agent.phrase} label="Copy the phrase for the chat" reveal />
          )}
        </Plaque>
      )}
    </div>
  )
}

function useAgentView() {
  const { canvas } = useCanvasUi()
  const { screens, done } = useReviewCount()
  const now = useNow()
  if (isShared || !canvas.flow) return undefined
  return agentView({
    withAgent: canvas.everyComment.filter((comment) => turnOf(comment) === 'agent'),
    screens: screens.length,
    approved: done,
    unresolved: canvas.flow.activeComments,
    canComment: canvas.canComment,
    waiting: canvas.state?.agentWaiting ?? false,
    actedAt: canvas.state?.agentActedAt,
    now,
  })
}
