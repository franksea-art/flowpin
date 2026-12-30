import { IconChevronDown, IconChevronRight, IconMessageCircle } from '@tabler/icons-react'
import { useEffect, useMemo, useRef } from 'react'
import { ApprovedSign } from '@/components/canvas/approved-mark'
import { ChangeDot } from '@/components/canvas/change-mark'
import { APPROVED_LABEL, changeLabel, hasPicture, KIND_LABEL, nodeIcon } from '@/components/canvas/node-labels'
import { useApproval } from '@/components/canvas/use-approval'
import { isClosed } from '@/components/comments/comment-info'
import { FluidList, FluidRow } from '@/components/fluid-list'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { useSize } from '@/lib/size-context'
import { cn } from '@/lib/utils'
import { commentNodeId } from '@shared/pins'
import type { Iteration, PlacedBranch, PlacedNode } from '@shared/schema'

const ROW = 'items-center gap-2 py-2 pr-2 lg:pointer-fine:py-1.25'

/** The flow's screens, like layers: a branch collapses here and on the canvas at the same time. */
export function ScreenTree({ iteration, labelledBy }: { iteration: Iteration; labelledBy: string }) {
  const { canvas, collapsedBranches } = useCanvasUi()
  const { approved } = useApproval()
  const { comments, selectedNodeId } = canvas
  const root = useRef<HTMLUListElement>(null)
  const entries = useMemo(() => outline(iteration), [iteration])
  const openByNode = useMemo(() => {
    const counts = new Map<string, number>()
    for (const comment of comments) {
      const nodeId = commentNodeId(comment)
      if (nodeId && !isClosed(comment)) counts.set(nodeId, (counts.get(nodeId) ?? 0) + 1)
    }
    return counts
  }, [comments])

  // A screen picked on the canvas may be out of view in a long list.
  useEffect(() => {
    if (selectedNodeId) root.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' })
  }, [selectedNodeId])

  const open = (nodes: readonly PlacedNode[]) => nodes.reduce((sum, node) => sum + (openByNode.get(node.id) ?? 0), 0)
  const review = (nodes: readonly PlacedNode[]) => {
    const screens = nodes.filter(hasPicture)
    return { done: screens.filter((node) => approved.has(node.id)).length, total: screens.length }
  }
  let index = 0
  return (
    <FluidList className="px-2 pb-2">
      <ul ref={root} aria-labelledby={labelledBy} className="flex flex-col">
        {entries.map(({ branch, nodes }) => {
          const rows = (nested: boolean) =>
            nodes.map((node) => (
              <li key={node.id}>
                <ScreenRow
                  index={index++}
                  node={node}
                  open={open([node])}
                  approved={approved.has(node.id)}
                  nested={nested}
                />
              </li>
            ))
          if (!branch) return rows(false)
          const collapsed = collapsedBranches.has(branch.id)
          return (
            <li key={`branch:${branch.id}`}>
              <BranchRow
                index={index++}
                branch={branch}
                collapsed={collapsed}
                open={open(nodes)}
                review={review(nodes)}
              />
              {!collapsed && (
                <ul aria-label={branch.title} className="flex flex-col">
                  {rows(true)}
                </ul>
              )}
            </li>
          )
        })}
      </ul>
    </FluidList>
  )
}

interface ScreenRowProps {
  index: number
  node: PlacedNode
  open: number
  approved: boolean
  nested: boolean
}

function ScreenRow({ index, node, open, approved, nested }: ScreenRowProps) {
  const { canvas, goToScreen } = useCanvasUi()
  const size = useSize()
  const selected = canvas.selectedNodeId === node.id
  const change = changeLabel(node, canvas.iteration?.iteration ?? 1)
  const marks = [change, approved ? APPROVED_LABEL : undefined].flatMap((mark) => mark?.toLowerCase() ?? [])
  const Glyph = nodeIcon(node)

  return (
    <FluidRow
      index={index}
      selected={selected}
      aria-current={selected || undefined}
      title={marks.length > 0 ? `${node.title} — ${marks.join(', ')}` : node.title}
      onClick={() => goToScreen(node.id)}
      className={cn(
        ROW,
        size.text,
        nested ? 'pl-7' : 'pl-2',
        selected ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
      )}
    >
      <Glyph aria-hidden size={size.icon} stroke={1.5} className="shrink-0" />
      {node.kind !== 'screen' && <span className="sr-only">{KIND_LABEL[node.kind]}:</span>}
      <span className="min-w-0 truncate">{node.title}</span>
      {change && (
        <span className="flex shrink-0 items-center">
          <ChangeDot change={node.change === 'new' ? 'new' : 'changed'} />
          <span className="sr-only">{change.toLowerCase()}</span>
        </span>
      )}
      {/* Counts and signs share the right edge, the sign last: down the list the signs stand in one column. */}
      <span className="ml-auto flex shrink-0 items-center gap-2 empty:hidden">
        <OpenCount count={open} />
        {approved && (
          <span className="flex items-center">
            <ApprovedSign />
            <span className="sr-only">{APPROVED_LABEL.toLowerCase()}</span>
          </span>
        )}
      </span>
    </FluidRow>
  )
}

interface BranchRowProps {
  index: number
  branch: PlacedBranch
  collapsed: boolean
  open: number
  review: { done: number; total: number }
}

function BranchRow({ index, branch, collapsed, open, review }: BranchRowProps) {
  const { draft, toggleBranch } = useCanvasUi()
  const size = useSize()
  const Chevron = collapsed ? IconChevronRight : IconChevronDown
  return (
    <FluidRow
      index={index}
      aria-expanded={!collapsed}
      title={branch.title}
      onClick={() => {
        draft.dropEmpty()
        toggleBranch(branch.id)
      }}
      className={cn(ROW, size.text, 'pl-2 text-muted-foreground hover:text-foreground')}
    >
      <Chevron aria-hidden size={size.icon} stroke={1.5} className="shrink-0" />
      <span className="min-w-0 truncate">{branch.title}</span>
      {/* In an expanded branch the counts and signs sit on the screens themselves. */}
      {collapsed && (
        <span className="ml-auto flex shrink-0 items-center gap-2 empty:hidden">
          <OpenCount count={open} />
          <ReviewedCount {...review} />
        </span>
      )}
    </FluidRow>
  )
}

/** The sign and "2/5" on a collapsed branch: its screens and their signs are out of sight. */
function ReviewedCount({ done, total }: { done: number; total: number }) {
  const size = useSize()
  if (done === 0) return null
  return (
    <span className={cn('flex shrink-0 items-center gap-1 tabular-nums', size.type.body)}>
      <ApprovedSign />
      <span aria-hidden>
        {done}/{total}
      </span>
      <span className="sr-only">
        {APPROVED_LABEL.toLowerCase()}: {done} of {total}
      </span>
    </span>
  )
}

export function OpenCount({ count }: { count: number }) {
  const size = useSize()
  if (count === 0) return null
  return (
    <span className={cn('ml-auto flex shrink-0 items-center gap-1 tabular-nums', size.type.body)}>
      <IconMessageCircle aria-hidden size={12} stroke={1.5} />
      <span className="sr-only">open comments:</span>
      {count}
    </span>
  )
}

/** Screens in list order: the viewer pages through them. */
export function screenOrder(iteration: Iteration): PlacedNode[] {
  return outline(iteration).flatMap((entry) => entry.nodes)
}

/** Same order as the canvas: a branch takes the place of its first screen. */
function outline(iteration: Iteration): { branch?: PlacedBranch; nodes: PlacedNode[] }[] {
  const shown = new Set<string>()
  return iteration.nodes.flatMap((node) => {
    const branch = iteration.branches.find((item) => item.id === node.branchId)
    if (!branch) return [{ nodes: [node] }]
    if (shown.has(branch.id)) return []
    shown.add(branch.id)
    return [{ branch, nodes: iteration.nodes.filter((item) => item.branchId === branch.id) }]
  })
}
