import type { ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { CopyButton } from '@/components/copy-button'
import { EmptyState } from '@/components/empty-state'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { typeClass } from '@/lib/type-scale'
import type { Canvas } from '@/lib/use-canvas'
import { cn } from '@/lib/utils'

const AGENT_PHRASE = 'Capture the app screens and show the flow on Flowpin'
/** Any Flowpin tool call by the agent starts the server on its own. */
const OPEN_PHRASE = 'Open Flowpin'
const SERVE_COMMAND = 'flowpin serve'

type Shown = 'unauthorized' | 'failed' | 'offline' | 'empty' | 'loading'

const TITLES: Record<Shown, string> = {
  unauthorized: 'The canvas needs a link with a key',
  failed: 'Couldn’t load the data',
  offline: 'The Flowpin server isn’t responding',
  empty: 'Your app’s flow will appear here',
  loading: 'Loading the flow…',
}

/** What the canvas shows while there's nothing to show. */
export function AppStatus() {
  const { canvas } = useCanvasUi()
  const shown = shownOf(canvas)
  return (
    // Top and bottom padding leaves room for the plaques floating over the canvas.
    <div className="flex min-h-full items-center justify-center py-16">
      {/* The region is always mounted, so the screen reader also announces an error after "Loading the flow…". */}
      <p role="status" className="sr-only">
        {TITLES[shown]}
      </p>
      <StatusBody shown={shown} />
    </div>
  )
}

function shownOf({ status, online, state }: Canvas): Shown {
  if (status === 'unauthorized') return 'unauthorized'
  if (status === 'failed') return 'failed'
  if (!online) return 'offline'
  if (state && state.flows.length === 0) return 'empty'
  return 'loading'
}

function StatusBody({ shown }: { shown: Shown }): ReactNode {
  const { canvas } = useCanvasUi()
  const { error, retry } = canvas
  const title = TITLES[shown]

  if (shown === 'unauthorized') {
    return (
      <EmptyState title={title}>
        <p className="text-pretty">
          Get the link from the agent, or run this command in the project folder to get a new one.
        </p>
        <Copyable text={SERVE_COMMAND} code />
      </EmptyState>
    )
  }
  if (shown === 'failed') {
    return (
      <EmptyState title={title}>
        {error && <p className="wrap-anywhere">{error}</p>}
        <div className="flex flex-wrap justify-center gap-2">
          <Button type="button" variant="tertiary" onClick={retry}>
            Try again
          </Button>
          <OtherFlowButton />
        </div>
      </EmptyState>
    )
  }
  if (shown === 'offline') {
    return (
      <EmptyState title={title}>
        <p className="text-pretty">Ask the agent working in this project to open the canvas:</p>
        <Copyable text={OPEN_PHRASE} />
        <p className="text-pretty">Or start the server yourself in the project folder. The canvas will connect on its own.</p>
        <Copyable text={SERVE_COMMAND} code />
      </EmptyState>
    )
  }
  if (shown === 'empty') {
    return (
      <EmptyState title={title}>
        <p className="text-pretty">
          Screens and transitions are published by the agent working in this project. Tell it:
        </p>
        <Copyable text={AGENT_PHRASE} />
        <p>No need to reload the page.</p>
      </EmptyState>
    )
  }
  return <LoadingCanvas />
}

/** The usual button for the flow list is among the tools, and there are none until an iteration loads. */
function OtherFlowButton() {
  const { canvas, panels } = useCanvasUi()
  if (panels.flows || !canvas.state || canvas.state.flows.length < 2) return null

  const showFlows = () => {
    flushSync(() => panels.set('flows', true))
    // The button is gone now that the list is open, so focus moves into the list.
    document.querySelector<HTMLElement>('[data-panel="flows"] [data-panel-hide]')?.focus()
  }
  return (
    <Button type="button" variant="tertiary" data-panel-toggle="flows" onClick={showFlows}>
      Choose another flow
    </Button>
  )
}

function Copyable({ text, code = false }: { text: string; code?: boolean }) {
  return (
    <div className="flex flex-col items-center gap-2 text-foreground">
      {code ? (
        <code className={cn('font-mono', typeClass('body'))}>{text}</code>
      ) : (
        <p className="text-pretty">“{text}”</p>
      )}
      <CopyButton text={text} />
    </div>
  )
}

function LoadingCanvas() {
  return (
    <div aria-hidden className="flex max-w-full items-center justify-center gap-10 overflow-hidden">
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-80 w-40 shrink-0 bg-active motion-reduce:animate-none" />
      ))}
    </div>
  )
}
