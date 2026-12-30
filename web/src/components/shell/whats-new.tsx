import { IconGitBranch, IconHistory, IconX } from '@tabler/icons-react'
import { useState, type ReactNode } from 'react'
import { ChangeDot } from '@/components/canvas/change-mark'
import { cardHeaderOf } from '@/components/canvas/find-card'
import { KIND_LABEL, nodeIcon } from '@/components/canvas/node-labels'
import { FluidList, FluidRow } from '@/components/fluid-list'
import { countOf, formatDate } from '@/components/format'
import { Heading } from '@/components/heading'
import { IconButton } from '@/components/icon-button'
import { libraryIcon } from '@/components/library-icon'
import { Popover } from '@/components/popover'
import { Button } from '@/components/ui/button'
import { changedScreens } from '@/components/viewer/viewer-controls'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { useDense, useMediaQuery, WIDE_HEADER } from '@/hooks/use-media-query'
import { fontWeights } from '@/lib/font-weight'
import { typeClass } from '@/lib/type-scale'
import { previousNumber } from '@/lib/use-previous-iteration'
import { cn } from '@/lib/utils'
import type { Iteration } from '@shared/schema'
import { CountedButton } from './counted-button'
import { screenOrder } from './screen-tree'

const HistoryIcon = libraryIcon(IconHistory)

/** Which iteration is on the canvas: what the agent did, from which branch, which screens changed. */
export function WhatsNew({ iteration }: { iteration: Iteration }) {
  const { canvas, showNode, openViewer } = useCanvasUi()
  const [open, setOpen] = useState(false)
  // Row buttons are bigger for touch, and on a tablet the word would take room from the flow name.
  const dense = useDense()
  const wide = useMediaQuery(WIDE_HEADER)
  const { summary, source, removed } = iteration
  // On the first iteration everything is new, and a count would say nothing.
  const first = iteration.iteration === 1
  // In screen list order: "Compare" opens the first changed screen, which is also first in the list.
  const order = screenOrder(iteration)
  const changed = (change: 'new' | 'changed') => order.filter((node) => node.change === change)
  const groups = [
    { change: 'new' as const, title: 'New', nodes: first ? [] : changed('new') },
    { change: 'changed' as const, title: 'Changed', nodes: changed('changed') },
  ].filter((group) => group.nodes.length > 0)
  const count = groups.reduce((sum, group) => sum + group.nodes.length, removed.length)
  const before = previousNumber(canvas.flow, iteration)
  const comparable = before ? changedScreens(iteration) : []

  const compare = () => {
    const [start] = comparable
    if (!start) return
    setOpen(false)
    openViewer(start.id, cardHeaderOf(start.id) ?? undefined, 'changed')
  }

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      label="What’s new in this iteration"
      align="end"
      trigger={
        <CountedButton
          icon={HistoryIcon}
          label="What’s new"
          count={count || undefined}
          spoken={count ? `What’s new, ${countOf(count, 'change', 'changes')}` : 'What’s new'}
          short={!dense && !wide}
          active={open}
        />
      }
      className={cn('flex w-90 flex-col gap-4 py-4', typeClass('body'))}
    >
      <div className="flex flex-col gap-0.5 px-4">
        <div className="flex items-center justify-between gap-2">
          <Heading variant="default">
            Iteration {iteration.iteration}
            <time
              dateTime={iteration.publishedAt}
              className="ml-2 text-muted-foreground"
              style={{ fontVariationSettings: fontWeights.normal }}
            >
              {formatDate(iteration.publishedAt)}
            </time>
          </Heading>
          {/* The button is taller than the heading line: negative margins keep it from stretching the header. */}
          <IconButton label="Close “What’s new”" className="-my-2 -mr-2 shrink-0" onClick={() => setOpen(false)}>
            <IconX />
          </IconButton>
        </div>
        {(source?.branch || source?.commit) && (
          <p className={cn('flex items-center gap-1.5 text-muted-foreground', typeClass('caption'))}>
            <IconGitBranch aria-hidden size={12} stroke={1.5} className="shrink-0" />
            <code className="min-w-0 font-mono wrap-anywhere">
              {[source.branch, source.commit?.slice(0, 7)].filter(Boolean).join(' · ')}
            </code>
          </p>
        )}
      </div>

      {summary && (
        <Section title="What was done">
          <p className="px-4 whitespace-pre-wrap wrap-break-word">{summary}</p>
        </Section>
      )}
      {groups.map(({ change, title, nodes }) => (
        <Section
          key={title}
          title={title}
          mark={<ChangeDot change={change} />}
          action={
            change === 'changed' &&
            comparable.length > 0 && (
              <Button
                type="button"
                variant="tertiary"
                aria-label={`Compare changed screens with iteration ${before}`}
                onClick={compare}
              >
                Compare
              </Button>
            )
          }
        >
          <FluidList className="px-2">
            <ul className="flex flex-col">
              {nodes.map((node, index) => {
                const Glyph = nodeIcon(node)
                return (
                  <li key={node.id}>
                    {/* The list stays open: people walk through the changes one after another. */}
                    <FluidRow
                      index={index}
                      title={node.title}
                      onClick={() => {
                        canvas.selectNode(node.id)
                        showNode(node.id)
                      }}
                      className="items-center gap-2 px-2 py-2 lg:pointer-fine:py-1"
                    >
                      <Glyph aria-hidden size={14} stroke={1.5} className="shrink-0 text-muted-foreground" />
                      <span className="min-w-0 truncate">{node.title}</span>
                    </FluidRow>
                  </li>
                )
              })}
            </ul>
          </FluidList>
        </Section>
      ))}
      {removed.length > 0 && (
        <Section title="Removed">
          <ul className="flex flex-col gap-1 px-4">
            {removed.map((node) => (
              <li key={node.id} className="wrap-break-word">
                {node.title}
                {node.kind !== 'screen' && <span className="text-muted-foreground"> · {KIND_LABEL[node.kind]}</span>}
              </li>
            ))}
          </ul>
        </Section>
      )}
      {!first && count === 0 && <p className="px-4 text-muted-foreground">No screens changed.</p>}
    </Popover>
  )
}

interface SectionProps {
  title: string
  /** The mark these screens carry in the list and on the canvas: the heading explains it as well. */
  mark?: ReactNode
  /** An action on the whole section, right of the heading. */
  action?: ReactNode
  children: ReactNode
}

function Section({ title, mark, action, children }: SectionProps) {
  return (
    <section className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2 px-4">
        <h3 className={cn('flex items-center gap-1.5 text-muted-foreground', typeClass('caption'))}>
          {mark}
          {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
  )
}
