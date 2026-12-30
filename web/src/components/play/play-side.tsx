import { Dialog } from '@base-ui/react/dialog'
import {
  IconAlertTriangle,
  IconArrowBackUp,
  IconArrowLeft,
  IconArrowRight,
  IconArrowsMaximize,
  IconMessages,
  IconRefresh,
  IconX,
} from '@tabler/icons-react'
import { motion } from 'motion/react'
import { useEffect, useId, useMemo, useRef, type ReactNode } from 'react'
import { NewCommentField } from '@/components/comments/new-comment-field'
import { FluidList, FluidRow } from '@/components/fluid-list'
import { countOf } from '@/components/format'
import { Heading } from '@/components/heading'
import { IconButton } from '@/components/icon-button'
import { menuIcon } from '@/components/menu-icon'
import { Plaque } from '@/components/plaque'
import { Scroll } from '@/components/scroll'
import { Button } from '@/components/ui/button'
import { Tooltip } from '@/components/ui/tooltip'
import { ViewerColumn } from '@/components/viewer-column'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { useMediaQuery } from '@/hooks/use-media-query'
import { KeyCap, ariaKeyShortcuts } from '@/lib/key-cap'
import { useShape } from '@/lib/shape-context'
import { SHORTCUTS, useShortcutText } from '@/lib/shortcuts'
import { useSize } from '@/lib/size-context'
import { spring } from '@/lib/springs'
import { cn } from '@/lib/utils'
import { commentNodeId } from '@shared/pins'
import type { Iteration, PlacedNode } from '@shared/schema'
import { choicesFrom, openFork, seenBefore, seenOf, type Choice, type PlayPass } from './play-path'
import type { PlayMoves } from './play-view'

/** Other keys do the same; one cap is enough for a hint. */
const [BACK_CAP] = SHORTCUTS.playBack.caps
const [NEXT_CAP] = SHORTCUTS.playNext.caps

interface PlaySideProps {
  pass: PlayPass
  iteration: Iteration
  node: PlacedNode
  choices: readonly Choice[]
  moves: PlayMoves
  onAim: (edgeId: string | undefined) => void
  toStage: () => void
}

/**
 * Everything for going through the flow, in one column beside the screen: the step, the path so far, what happens
 * next and a comment on this screen.
 */
export function PlaySide({ pass, iteration, node, choices, moves, onAim, toStage }: PlaySideProps) {
  // With room, the ways stay at the bottom, in one place from step to step. In a narrow or low window the open field
  // and many ways wouldn't fit under each other: the column scrolls as one, the ways before the path.
  const split = useMediaQuery('(min-width: 40rem) and (min-height: 40rem)')
  const next =
    choices.length === 0 ? (
      <PathEnd pass={pass} iteration={iteration} node={node} moves={moves} split={split} />
    ) : (
      <Ways pass={pass} node={node} choices={choices} moves={moves} onAim={onAim} split={split} />
    )
  // Keyed by the step: a transition back onto the same screen is a new step too, and folds the field.
  const comment = <StepComment key={pass.steps.length} node={node} toStage={toStage} />
  const path = <PathSoFar pass={pass} iteration={iteration} moves={moves} split={split} />

  return (
    <ViewerColumn>
      <Plaque className="mx-3 mb-3 flex max-h-1/2 shrink-0 flex-col overflow-hidden sm:m-0 sm:max-h-none sm:min-h-0 sm:flex-1">
        <Header pass={pass} iteration={iteration} node={node} moves={moves} split={split} />
        {split ? (
          <>
            <Scroll>{path}</Scroll>
            {next}
            {comment}
          </>
        ) : (
          <Scroll>
            {next}
            {comment}
            {path}
          </Scroll>
        )}
      </Plaque>
    </ViewerColumn>
  )
}

interface HeaderProps {
  pass: PlayPass
  iteration: Iteration
  node: PlacedNode
  moves: PlayMoves
  split: boolean
}

/** The step and how much of the flow you've seen. The buttons take you off the path: to the viewer, to the start, out. */
function Header({ pass, iteration, node, moves, split }: HeaderProps) {
  const { stopPlay, openViewer } = useCanvasUi()
  const keys = useShortcutText()
  const size = useSize()
  const number = pass.steps.length
  const { seen, total } = useMemo(() => seenOf(pass, iteration), [pass, iteration])

  return (
    <div className="flex shrink-0 flex-col gap-2 border-b py-2 ps-4 pe-2">
      <div className="flex items-center gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
          <Dialog.Title
            title={split ? undefined : node.title}
            render={<Heading className="max-w-full truncate tabular-nums" />}
          >
            Step {number}
            {/* The path names the screen. Scrolled as one, the column has the path at its end, out of sight. */}
            <span className={cn(split && 'sr-only')}>: {node.title}</span>
          </Dialog.Title>
          {total > 0 && (
            <span className={cn('whitespace-nowrap text-muted-foreground tabular-nums', size.type.caption)}>
              {seen} of {countOf(total, 'screen', 'screens')} seen
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          {/* The viewer is where pins go and threads are read: closing it carries on from this step. */}
          <IconButton label="Open in viewer" onClick={(event) => openViewer(node.id, event.currentTarget)}>
            <IconArrowsMaximize />
          </IconButton>
          <IconButton label="Start over" disabled={number === 1} onClick={() => moves.backTo(0)}>
            <IconRefresh />
          </IconButton>
          <IconButton label={SHORTCUTS.playExit.label} shortcut={keys(SHORTCUTS.playExit)} onClick={stopPlay}>
            <IconX />
          </IconButton>
        </div>
      </div>
      {total > 0 && (
        // The words above say the same to a screen reader.
        <div aria-hidden className="h-1 overflow-hidden rounded-full bg-active">
          <motion.div
            className="h-full origin-left rounded-full bg-fluid-accent"
            initial={false}
            animate={{ scaleX: seen / total }}
            transition={spring.moderate}
          />
        </div>
      )}
    </div>
  )
}

interface WaysProps {
  pass: PlayPass
  node: PlacedNode
  choices: readonly Choice[]
  moves: PlayMoves
  onAim: (edgeId: string | undefined) => void
  split: boolean
}

/** What the app's user can do next, each way a row picked by its number. A single way is the main button. */
function Ways({ pass, node, choices, moves, onAim, split }: WaysProps) {
  const single = choices.length === 1

  return (
    <NextSection
      title={node.kind === 'decision' ? 'Pick an answer' : 'What happens next?'}
      pass={pass}
      moves={moves}
      split={split}
    >
      <ul className="flex flex-col gap-1.5 px-3 pb-3">
        {choices.map((choice, index) => (
          <li key={choice.edge.id}>
            <Way
              choice={choice}
              cap={single ? NEXT_CAP : index < 9 ? String(index + 1) : undefined}
              // An error is shown red, and red doesn't read on the light main button.
              main={single && choice.edge.tone !== 'error'}
              tried={pass.tried.has(choice.edge.id)}
              onPick={() => moves.go(choice)}
              onAim={onAim}
            />
          </li>
        ))}
      </ul>
    </NextSection>
  )
}

interface WayProps {
  choice: Choice
  /** The key that picks it, shown where there's a keyboard. */
  cap?: string
  main: boolean
  tried: boolean
  onPick: () => void
  onAim: (edgeId: string | undefined) => void
}

/** The app's action, and under it where it leads. An error is more than red: an icon and a word for screen readers. */
function Way({ choice, cap, main, tried, onPick, onAim }: WayProps) {
  const shape = useShape()
  const size = useSize()
  const { edge, to } = choice
  const error = edge.tone === 'error'
  // A transition without words is named by where it leads, so that isn't repeated under it.
  const leads = Boolean(edge.label)

  return (
    <button
      type="button"
      onClick={onPick}
      onPointerEnter={() => onAim(edge.id)}
      onPointerLeave={() => onAim(undefined)}
      onFocus={() => onAim(edge.id)}
      onBlur={() => onAim(undefined)}
      aria-keyshortcuts={cap && ariaKeyShortcuts(cap)}
      className={cn(
        'flex w-full cursor-pointer items-center gap-2 border px-3 py-2 text-left transition-colors duration-80',
        main
          ? 'border-foreground bg-foreground text-background hover:bg-foreground/90'
          : 'border-border bg-hover text-foreground hover:bg-active',
        shape.item,
        size.text,
      )}
    >
      {error && <IconAlertTriangle aria-hidden size={size.icon} stroke={1.5} className="shrink-0 text-error-text" />}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className={cn('wrap-break-word', error && 'text-error-text')}>
          {error && <span className="sr-only">Error: </span>}
          {edge.label || to.title}
        </span>
        {(leads || tried) && (
          <span
            className={cn('wrap-break-word', size.type.caption, main ? 'text-background/70' : 'text-muted-foreground')}
          >
            {leads && (
              <>
                <span className="sr-only">, leads to </span>
                {to.title}
              </>
            )}
            {leads && tried && <span aria-hidden> · </span>}
            {tried && (
              <>
                <span className="sr-only">, </span>seen
              </>
            )}
          </span>
        )}
      </span>
      {cap && (
        <KeyCap aria-hidden tone={main ? 'inverted' : 'default'} className="pointer-coarse:hidden">
          {cap}
        </KeyCap>
      )}
      <IconArrowRight
        aria-hidden
        size={size.icon}
        stroke={1.5}
        className={cn('shrink-0', !main && 'text-muted-foreground')}
      />
    </button>
  )
}

interface NextSectionProps {
  title: string
  pass: PlayPass
  moves: PlayMoves
  split: boolean
  children: ReactNode
}

/** The bottom of the column, what to do from this step, with Back beside its heading. Many ways scroll inside it. */
function NextSection({ title, pass, moves, split, children }: NextSectionProps) {
  const id = useId()
  return (
    // Short of height, the ways give way to the open field and scroll: its button stays in sight.
    <section aria-labelledby={id} className={cn('flex flex-col', split && 'max-h-3/5 min-h-24 border-t')}>
      <div className="flex shrink-0 items-center justify-between gap-2 py-2 ps-4 pe-2">
        <Heading as="h3" id={id} className="min-w-0 wrap-break-word">
          {title}
        </Heading>
        <Tooltip content={SHORTCUTS.playBack.label} shortcut={BACK_CAP} side="top">
          <Button
            type="button"
            variant="ghost"
            leadingIcon={menuIcon(IconArrowLeft)}
            disabled={pass.steps.length === 1}
            aria-keyshortcuts={ariaKeyShortcuts(BACK_CAP)}
            onClick={moves.back}
            className="shrink-0"
          >
            Back
          </Button>
        </Tooltip>
      </div>
      {split ? <Scroll>{children}</Scroll> : children}
    </section>
  )
}

interface PathEndProps {
  pass: PlayPass
  iteration: Iteration
  node: PlacedNode
  moves: PlayMoves
  split: boolean
}

/** Nothing leads on from here. Not an error: the way back to what's left to try, or out. */
function PathEnd({ pass, iteration, node, moves, split }: PathEndProps) {
  const { stopPlay } = useCanvasUi()
  const size = useSize()
  const fork = openFork(pass, iteration)
  const forkNode = fork === undefined ? undefined : iteration.nodes.find((item) => item.id === pass.steps[fork]?.nodeId)
  const left = forkNode ? choicesFrom(iteration, forkNode.id).filter(({ edge }) => !pass.tried.has(edge.id)).length : 0
  const leave = (
    <Button type="button" variant={forkNode ? 'tertiary' : 'primary'} onClick={stopPlay}>
      {SHORTCUTS.playExit.label}
    </Button>
  )

  return (
    <NextSection title="End of this path" pass={pass} moves={moves} split={split}>
      <div className={cn('flex flex-col gap-3 px-4 pb-3 text-muted-foreground', size.type.body)}>
        <p className="text-pretty wrap-break-word">
          Nothing leads on from “{node.title}”.{' '}
          {forkNode
            ? `At “${forkNode.title}” ${left === 1 ? 'one way is' : `${left} ways are`} still to try.`
            : 'Every way on this path has been tried.'}
        </p>
        <div className="flex flex-wrap gap-2">
          {forkNode && fork !== undefined ? (
            <>
              <Button
                type="button"
                variant="primary"
                leadingIcon={menuIcon(IconArrowBackUp)}
                title={`Back to “${forkNode.title}”`}
                onClick={() => moves.backTo(fork)}
                className="max-w-full overflow-hidden"
              >
                Back to “{forkNode.title}”
              </Button>
              {leave}
            </>
          ) : (
            <>
              {leave}
              {pass.steps.length > 1 && (
                <Button type="button" variant="tertiary" onClick={() => moves.backTo(0)}>
                  Start over
                </Button>
              )}
            </>
          )}
        </div>
      </div>
    </NextSection>
  )
}

/** A comment on the whole screen of the step, written without leaving Play. The comments already on it open in the viewer. */
function StepComment({ node, toStage }: { node: PlacedNode; toStage: () => void }) {
  const { canvas, openViewer, viewerNode } = useCanvasUi()
  const count = useMemo(
    () => canvas.comments.filter((comment) => commentNodeId(comment) === node.id).length,
    [canvas.comments, node.id],
  )
  // Opened over Play, the viewer has the field for this screen, and the typed text goes on there.
  if (viewerNode) return null

  const where = node.kind === 'decision' ? 'question' : 'screen'
  const here = `${countOf(count, 'comment', 'comments')} on this ${where}`
  return (
    <NewCommentField
      node={node}
      fold={{
        label: `Comment on this ${where}…`,
        onFold: toStage,
        beside: count > 0 && (
          <Tooltip content={here}>
            <Button
              type="button"
              variant="ghost"
              leadingIcon={menuIcon(IconMessages)}
              aria-label={`${here}. Open in viewer`}
              onClick={(event) => openViewer(node.id, event.currentTarget)}
              className="shrink-0 tabular-nums"
            >
              {count}
            </Button>
          </Tooltip>
        ),
      }}
    />
  )
}

interface PathSoFarProps {
  pass: PlayPass
  iteration: Iteration
  moves: PlayMoves
  split: boolean
}

/**
 * Where you've been, one line down: any earlier step is one click back. The steps have no numbers, which read as the
 * numbers of the ways. How far you are is in the header, in screens seen: the length of a path isn't known ahead.
 */
function PathSoFar({ pass, iteration, moves, split }: PathSoFarProps) {
  const size = useSize()
  const id = useId()
  const list = useRef<HTMLOListElement>(null)
  const byId = useMemo(() => new Map(iteration.nodes.map((node) => [node.id, node])), [iteration])
  const labels = useMemo(() => new Map(iteration.edges.map((edge) => [edge.id, edge.label])), [iteration])
  const last = pass.steps.length - 1
  const here = seenBefore(pass) ? 'You’ve been here before' : 'You’re here'

  // A long path or a loop scrolls the list: the step you're on stays in view. Scrolled as one, the column keeps the
  // ways in view instead.
  useEffect(() => {
    if (split) list.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' })
  }, [last, split])

  return (
    // Under the ways, in a column that scrolls as one, the path needs its name.
    <section
      aria-label={split ? 'Your path' : undefined}
      aria-labelledby={split ? undefined : id}
      className={cn('flex flex-col', !split && 'border-t')}
    >
      {!split && (
        <Heading as="h3" id={id} className="px-4 pt-3">
          Your path
        </Heading>
      )}
      <FluidList className="p-2">
        <ol ref={list} className="flex flex-col">
          {pass.steps.map((step, index) => {
            const node = byId.get(step.nodeId)
            const taken = pass.steps[index + 1]?.via
            const current = index === last
            const note = current ? here : taken === undefined ? undefined : labels.get(taken)
            const title = node?.title ?? step.nodeId
            return (
              <li key={`${index}:${step.nodeId}`}>
                <FluidRow
                  index={index}
                  selected={current}
                  aria-current={current ? 'step' : undefined}
                  onClick={() => moves.backTo(index)}
                  className={cn(
                    'items-start gap-3 px-2 py-1.5',
                    size.text,
                    current ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {/* The line runs through the row's padding too, so the rows join into one. */}
                  <span aria-hidden className="relative -my-1.5 w-2 shrink-0 self-stretch">
                    {index > 0 && <span className="absolute inset-x-0 top-0 mx-auto h-3 w-px bg-border" />}
                    <span
                      className={cn(
                        'absolute inset-x-0 top-3 mx-auto size-2 rounded-full',
                        current ? 'bg-fluid-accent' : 'bg-muted-foreground',
                      )}
                    />
                    {index < last && <span className="absolute inset-x-0 top-5 bottom-0 mx-auto w-px bg-border" />}
                  </span>
                  <span className="flex min-w-0 flex-col">
                    {current ? (
                      <Heading as="span" className="wrap-break-word">
                        {title}
                      </Heading>
                    ) : (
                      <span className="wrap-break-word">{title}</span>
                    )}
                    {note && (
                      <span className={cn('wrap-break-word text-muted-foreground', size.type.caption)}>{note}</span>
                    )}
                  </span>
                </FluidRow>
              </li>
            )
          })}
        </ol>
      </FluidList>
    </section>
  )
}
