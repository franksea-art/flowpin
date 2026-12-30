import { IconX } from '@tabler/icons-react'
import type { ReactNode } from 'react'
import { EmptyState } from '@/components/empty-state'
import { Heading } from '@/components/heading'
import { IconButton } from '@/components/icon-button'
import { PanelTitle } from '@/components/panel-title'
import { Button } from '@/components/ui/button'
import { Tabs, TabsItem, TabsPanel } from '@/components/ui/tabs'
import { useCanvasUi, type CommentFilter } from '@/hooks/use-canvas-ui'
import { isShared } from '@/lib/api'
import { typeClass } from '@/lib/type-scale'
import { cn } from '@/lib/utils'
import type { Comment } from '@shared/schema'
import { isClosed, turnOf, type Turn } from './comment-info'
import { CommentBrowser } from './comment-browser'
import { CommentList } from './comment-list'
import { NewCommentField } from './new-comment-field'

const TABS: readonly CommentFilter[] = ['active', 'closed']
const TABS_ID = 'comment-filter'

export function CommentPanel() {
  const { canvas, panels, filter, setFilter, viewerNode, play } = useCanvasUi()
  const { comments, lostComments, everyComment } = canvas
  const tab = TABS.indexOf(filter)
  const closedCount = everyComment.filter(isClosed).length
  const matches = (comment: Comment) => isClosed(comment) === (filter === 'closed')
  const placed = comments.filter(matches)
  const lost = lostComments.filter(matches)
  const selectedNode = canvas.iteration?.nodes.find((node) => node.id === canvas.selectedNodeId)

  const list =
    placed.length + lost.length === 0 ? (
      <NoComments any={everyComment.length > 0} />
    ) : (
      <>
        {placed.length > 0 &&
          (filter === 'active' && !isShared ? (
            <TurnGroups comments={placed} />
          ) : (
            <CommentList comments={placed} label="Comments" />
          ))}
        {lost.length > 0 && (
          <section aria-labelledby="lost-comments" className="mt-2">
            <Heading as="h3" id="lost-comments" size="caption" variant="default" className="px-4 pt-2">
              Detached ({lost.length})
            </Heading>
            <p className={cn('px-4 pb-1 text-pretty text-muted-foreground', typeClass('caption'))}>
              Their screens are no longer in this iteration.
            </p>
            <CommentList comments={lost} label="Detached comments" />
          </section>
        )}
      </>
    )

  return (
    <div className="flex h-full flex-col">
      <PanelTitle title="Comments">
        <IconButton label="Hide comments" data-panel-hide onClick={() => panels.set('comments', false, true)}>
          <IconX />
        </IconButton>
      </PanelTitle>
      <CommentBrowser
        comments={everyComment}
        active={!viewerNode}
        header={
          everyComment.length > 0 && (
            <Tabs
              aria-label="Which comments to show"
              idPrefix={TABS_ID}
              selectedIndex={tab}
              onSelect={(index) => setFilter(TABS[index])}
              className="mx-2 mb-2 shrink-0"
            >
              <TabsItem index={0} label={`Open (${everyComment.length - closedCount})`} />
              <TabsItem index={1} label={`Resolved (${closedCount})`} />
            </Tabs>
          )
        }
        // The viewer and Play have a field of their own: two fields can't share one typed text.
        footer={!viewerNode && !play && <NewCommentField node={selectedNode} />}
      >
        {everyComment.length === 0 ? (
          list
        ) : (
          <TabsPanel index={tab} selectedIndex={tab} idPrefix={TABS_ID}>
            {list}
          </TabsPanel>
        )}
      </CommentBrowser>
    </div>
  )
}

const TURN_GROUPS: readonly { turn: Turn; title: string }[] = [
  { turn: 'you', title: 'Waiting for you' },
  { turn: 'agent', title: 'With the agent' },
  { turn: 'draft', title: 'Drafts' },
]

/** Open comments grouped by whose turn it is, starting with what's waiting for you. A single group gets no heading. */
function TurnGroups({ comments }: { comments: readonly Comment[] }) {
  const groups = TURN_GROUPS.map((group) => ({
    ...group,
    items: comments.filter((comment) => turnOf(comment) === group.turn),
  })).filter((group) => group.items.length > 0)

  if (groups.length === 1) return <CommentList comments={comments} label="Comments" />
  return groups.map(({ turn, title, items }, index) => (
    <section key={turn} aria-labelledby={`turn-${turn}`} className={cn(index > 0 && 'mt-2')}>
      <Heading as="h3" id={`turn-${turn}`} size="caption" variant="default" className="px-4 pt-2 pb-1">
        {title} ({items.length})
      </Heading>
      <CommentList comments={items} label={title} />
    </section>
  ))
}

function NoComments({ any }: { any: boolean }) {
  const { canvas, filter, setCommentMode } = useCanvasUi()

  if (any) {
    return (
      <QuietLine>
        {filter === 'closed' ? 'No resolved comments.' : 'No open comments. Everything is resolved.'}
      </QuietLine>
    )
  }
  if (!canvas.canComment) return <QuietLine>No comments on this iteration.</QuietLine>
  return (
    <EmptyState compact title="No comments yet">
      <p className="text-pretty">
        Press C, then click a screen or drag over part of it where something needs changing or you have a question for
        the agent.
      </p>
      <Button type="button" variant="tertiary" onClick={() => setCommentMode(true)}>
        Comment
      </Button>
    </EmptyState>
  )
}

function QuietLine({ children }: { children: ReactNode }) {
  return <p className={cn('px-4 py-4 text-pretty text-muted-foreground', typeClass('body'))}>{children}</p>
}
