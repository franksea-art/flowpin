import { turnOf } from '@/components/comments/comment-info'
import { CopyButton } from '@/components/copy-button'
import { Plaque } from '@/components/plaque'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { isShared } from '@/lib/api'
import { typeClass } from '@/lib/type-scale'
import { cn } from '@/lib/utils'

const CHAT_PHRASE = 'Pick up my comments from Flowpin'

type AgentState = 'untaken' | 'taken' | 'waiting'

// The dot matches the pin color for this status: "Sent", "With the agent".
const DOT: Record<AgentState, string> = {
  untaken: 'bg-status-open',
  taken: 'bg-status-acknowledged',
  waiting: 'bg-success',
}

/** Whose turn it is after sending. The server only knows whether the agent picked up the comments, so we never say "working". */
export function AgentStatus({ className }: { className?: string }) {
  const agent = useAgentState()
  return (
    <div role="status" className={cn('shrink-0 empty:absolute', className)}>
      {agent && (
        <Plaque
          className={cn(
            'pointer-events-auto flex min-h-9 flex-wrap items-center gap-x-2 gap-y-1 py-1 pl-3',
            agent.state === 'untaken' ? 'pr-1' : 'pr-3',
            typeClass('body', 'compact'),
          )}
        >
          <span aria-hidden className={cn('size-1.5 shrink-0 rounded-full', DOT[agent.state])} />
          <span className="whitespace-nowrap">{agent.text}</span>
          {agent.state === 'untaken' && <CopyButton text={CHAT_PHRASE} label="Copy the phrase for the chat" reveal />}
        </Plaque>
      )}
    </div>
  )
}

function useAgentState(): { state: AgentState; text: string } | undefined {
  const { canvas } = useCanvasUi()
  if (isShared || !canvas.flow) return undefined
  const waiting = canvas.state?.agentWaiting ?? false
  const withAgent = canvas.everyComment.filter((comment) => turnOf(comment) === 'agent')
  const untaken = withAgent.filter((comment) => comment.status === 'open').length
  const taken = withAgent.filter((comment) => comment.status === 'acknowledged').length

  if (untaken > 0 && !waiting) return { state: 'untaken', text: `Not picked up yet: ${untaken}` }
  if (taken > 0) return { state: 'taken', text: `With the agent: ${taken}` }
  if (waiting) return { state: 'waiting', text: 'Agent is waiting' }
  return undefined
}
