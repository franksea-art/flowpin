import { IconChevronDown, IconMessageCircle } from '@tabler/icons-react'
import { turnOf } from '@/components/comments/comment-info'
import { Heading } from '@/components/heading'
import { libraryIcon } from '@/components/library-icon'
import { Logo } from '@/components/logo'
import { Plaque } from '@/components/plaque'
import { Button } from '@/components/ui/button'
import { DropdownContent, DropdownMenu, DropdownTrigger } from '@/components/ui/dropdown'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { useMediaQuery, WIDE_HEADER } from '@/hooks/use-media-query'
import { useShare } from '@/hooks/use-share'
import { isShared } from '@/lib/api'
import { typeClass } from '@/lib/type-scale'
import { cn } from '@/lib/utils'
import type { FlowSummary } from '@shared/api'
import { AgentStatus } from './agent-status'
import { CountedButton } from './counted-button'
import { IterationItems, useIterations } from './iteration-items'
import { NarrowFlowMenu } from './narrow-flow-menu'
import { ScreenThemeButton, ScreenThemeSwitch } from './screen-theme-switch'
import { SendControls } from './send-controls'
import { SHARE_PENDING, ShareMenu } from './share-menu'
import { WhatsNew } from './whats-new'

const ChevronDownIcon = libraryIcon(IconChevronDown)
const BAR = 'pointer-events-auto flex h-11 items-center gap-1 p-1 lg:pointer-fine:h-9'

/** Top row: on the left, what's on the canvas; in the middle, whether the agent is waiting; on the right, actions. */
export function AppHeader() {
  const { canvas, panels, hasComments } = useCanvasUi()
  const { state, flow, iteration } = canvas
  const share = useShare()
  const wide = useMediaQuery(WIDE_HEADER)
  const title = flow?.title ?? state?.project.name ?? 'Flowpin'
  // Nobody replies in the shared file, so there the count is how many aren't resolved.
  const count = isShared
    ? (flow?.activeComments ?? 0)
    : canvas.everyComment.filter((comment) => turnOf(comment) === 'you').length

  return (
    <header className="pointer-events-none absolute inset-x-3 top-3 z-10 flex items-start gap-2">
      {/* The left half holds more words: split evenly with the right, the flow name wouldn't fit. */}
      <div className="flex min-w-0 flex-1 xl:min-w-150">
        <Plaque className={cn(BAR, 'min-w-0')}>
          <Logo className="mx-0.5 size-6 shrink-0" />
          {panels.docked || !flow ? (
            <>
              <Heading as="h1" title={title} className="min-w-0 truncate pr-2">
                {title}
              </Heading>
              <SourceChip />
              {flow && <WideIterations flow={flow} />}
              {wide ? <ScreenThemeSwitch /> : <ScreenThemeButton />}
            </>
          ) : (
            <NarrowFlowMenu flow={flow} title={title} share={share} />
          )}
        </Plaque>
        <span role="status" className="sr-only">
          {share.pending && SHARE_PENDING}
        </span>
      </div>

      {panels.docked && wide && <AgentStatus />}

      {flow && (iteration || hasComments || !isShared) && (
        <div className="flex justify-end lg:flex-1">
          <Plaque className={cn(BAR, 'shrink-0')}>
            {iteration && <WhatsNew iteration={iteration} />}
            {hasComments && (
              <CountedButton
                icon={CommentsIcon}
                label="Comments"
                count={count || undefined}
                spoken={count ? `Comments, ${count} ${isShared ? 'open' : 'waiting for you'}` : 'Comments'}
                active={panels.comments}
                data-panel-toggle="comments"
                aria-expanded={panels.comments}
                onClick={() => panels.set('comments', !panels.comments, true)}
              />
            )}
            {!isShared && panels.docked && iteration && <ShareMenu share={share} />}
            {!isShared && <SendControls key={flow.flowId} />}
          </Plaque>
        </div>
      )}
    </header>
  )
}

const CommentsIcon = libraryIcon(IconMessageCircle)

/** Where the screens were captured from. The full text is in "What's new": the row only has room on a very wide window, and this gives way first. */
function SourceChip() {
  const { canvas } = useCanvasUi()
  const { branch, commit } = canvas.iteration?.source ?? {}
  const text = [branch, commit?.slice(0, 7)].filter(Boolean).join(' · ')
  if (!text) return null
  return (
    <span
      title={text}
      className={cn(
        'hidden max-w-48 min-w-16 shrink-99 truncate rounded-md bg-hover px-1.5 py-0.5 font-mono text-muted-foreground 2xl:block',
        typeClass('caption'),
      )}
    >
      {text}
    </span>
  )
}

function WideIterations({ flow }: { flow: FlowSummary }) {
  const { numbers, current, label } = useIterations(flow)
  if (numbers.length < 2) {
    return (
      <span className={cn('shrink-0 px-2 text-muted-foreground', typeClass('body', 'compact'))}>{label}</span>
    )
  }
  return (
    <DropdownMenu>
      <DropdownTrigger
        render={
          <Button type="button" variant="ghost" trailingIcon={ChevronDownIcon} className="shrink-0 pl-2">
            {label}
          </Button>
        }
      />
      <DropdownContent checkedIndex={current} className="w-56">
        <IterationItems flow={flow} />
      </DropdownContent>
    </DropdownMenu>
  )
}
