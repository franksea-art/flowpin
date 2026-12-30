import type { NodeProps } from '@xyflow/react'
import { IconChevronDown, IconChevronRight, IconMessageCircle } from '@tabler/icons-react'
import { memo, type CSSProperties } from 'react'
import { isClosed } from '@/components/comments/comment-info'
import { countOf, pluralOf } from '@/components/format'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { typeClass } from '@/lib/type-scale'
import { cn } from '@/lib/utils'
import { BRANCH_GAP, BRANCH_HEADER, BRANCH_PADDING, CARD_HEADER } from '@shared/layout'
import { commentNodeId } from '@shared/pins'
import { ApprovedSign } from './approved-mark'
import type { BranchNode } from './build-flow'
import { labelFrom } from './description-room'
import { Mark } from './mark'
import { APPROVED_LABEL, hasPicture } from './node-labels'
import { useApproval } from './use-approval'

const ZOOM = 'var(--canvas-zoom, 1)'
const LABEL = 24
const SNAPSHOTS_TOP = BRANCH_HEADER + BRANCH_PADDING + CARD_HEADER
/** 1 while the branch's screens show their titles, 0 once the zoom is too small for them. */
const CARD_LABELS = `clamp(0, (${ZOOM} - var(--cards-from)) * 1000 + 1, 1)`
const MIDDLE = `${BRANCH_HEADER / 2}px + ${LABEL / 2}px / ${ZOOM}`
const ABOVE_CARDS = `${SNAPSHOTS_TOP}px - ${LABEL}px * ${CARD_LABELS} / ${ZOOM}`

/**
 * Where the label ends, measured from the top of the frame. Usually it sits in the middle of its band; at small zoom
 * it rises above the screen titles, and once those are hidden, above the screenshots themselves.
 */
const LABEL_BOTTOM = { open: `min(${MIDDLE}, ${ABOVE_CARDS})`, collapsed: `(${MIDDLE})` }

/**
 * The zoom from which the label fits between the gap above the frame and the screens. Below it there is no label:
 * it would cover the screenshots or whatever sits above the branch.
 */
const IN_BAND = LABEL / 2 / (BRANCH_HEADER / 2 + BRANCH_GAP)
/** Above the screenshots one line fits, the branch label; with screen titles shown it needs room for two. */
const ONE_LINE = LABEL / (SNAPSHOTS_TOP + BRANCH_GAP)
const LABEL_FROM = {
  open: `max(${IN_BAND}, ${ONE_LINE} + ${ONE_LINE} * ${CARD_LABELS})`,
  collapsed: `${IN_BAND}`,
}

/**
 * Below this zoom the label is taller than the header band and sticks out above the frame. A plate sized to the text
 * would leave a step, so the label becomes a band across the full frame width and forms its top: FULL is 1, above it 0.
 */
const FULL = `clamp(0, (${LABEL / BRANCH_HEADER} - ${ZOOM}) * 1000, 1)`

/** Narrower than this, the title shrinks to scraps like "Si.": the count goes first, then the whole label. */
const TITLE_MIN = 64
/** Chevron and button padding. */
const CHROME = 30
/** "3 screens" with the gap before it. */
const COUNT = 60
/** Open comment count with its gap. */
const COMMENTS = 32
/** "Looks good" count, as in "2/5", with its gap. */
const REVIEWED = 44

export const BranchFrame = memo(function BranchFrame({ data: { branch, collapsed }, width }: NodeProps<BranchNode>) {
  const { canvas, toggleBranch, draft } = useCanvasUi()
  const { approved } = useApproval()
  const inside = new Set(branch.nodes)
  const open = canvas.comments.filter((comment) => !isClosed(comment) && inside.has(commentNodeId(comment) ?? '')).length
  const count = branch.nodes.length
  const screens = canvas.iteration?.nodes.filter((node) => inside.has(node.id) && hasPicture(node)) ?? []
  const done = collapsed ? screens.filter((node) => approved.has(node.id)).length : 0
  const Chevron = collapsed ? IconChevronRight : IconChevronDown
  // The widest card keeps its title the longest.
  const widths = canvas.iteration?.nodes.filter((node) => inside.has(node.id)).map((node) => node.width) ?? []
  const widest = Math.max(1, ...widths)
  const frameWidth = width ?? branch.width
  const titleFrom = (CHROME + TITLE_MIN) / frameWidth
  const countFrom =
    (CHROME + TITLE_MIN + (collapsed ? COUNT : 0) + (open > 0 ? COMMENTS : 0) + (done > 0 ? REVIEWED : 0)) / frameWidth
  const labelBottom = `calc(${collapsed ? LABEL_BOTTOM.collapsed : LABEL_BOTTOM.open})`

  return (
    <div className="relative size-full rounded-xl bg-hover">
      <button
        type="button"
        aria-expanded={!collapsed}
        title={branch.title}
        onClick={() => {
          draft.dropEmpty()
          toggleBranch(branch.id)
        }}
        style={
          {
            '--cards-from': labelFrom(widest),
            '--label-from': `max(${collapsed ? LABEL_FROM.collapsed : LABEL_FROM.open}, ${titleFrom})`,
            '--word-from': countFrom,
            '--label-bottom': labelBottom,
            '--plate-full': FULL,
            bottom: 'calc(100% - var(--label-bottom))',
            maxWidth: `calc(${frameWidth}px * ${ZOOM})`,
            minWidth: `calc(${frameWidth}px * ${ZOOM} * var(--plate-full))`,
          } as CSSProperties
        }
        className={cn(
          typeClass('caption'),
          'pointer-events-auto absolute left-0 flex h-6 origin-bottom-left cursor-pointer items-center gap-x-2 overflow-hidden px-2 text-left leading-6 whitespace-nowrap text-muted-foreground unzoom-label branch-plate hover:text-foreground',
          // A collapsed frame is covered by the label entirely and stays a plate; an open frame continues below it.
          collapsed ? 'rounded-md' : 'rounded-t-md branch-plate-open',
        )}
      >
        <Chevron aria-hidden size={14} stroke={1.5} className="-mr-1 shrink-0" />
        <span className="max-w-max min-w-8 flex-1 truncate text-foreground">{branch.title}</span>
        <span className="flex shrink-0 items-center gap-x-2 canvas-word">
          {/* An open branch shows its screens inside the frame, so the room goes to the title. */}
          {collapsed && (
            <Mark
              lead={count}
              label={pluralOf(count, 'screen', 'screens')}
              title={countOf(count, 'screen', 'screens')}
              className="min-w-4"
            />
          )}
          {open > 0 && (
            <span className="inline-flex shrink-0 items-center gap-1">
              <IconMessageCircle aria-hidden size={12} stroke={1.5} />
              <span className="sr-only">Open comments:</span>
              {open}
            </span>
          )}
          {/* A collapsed branch hides its screens and their signs: how many look good shows here instead. */}
          {done > 0 && (
            <span className="inline-flex shrink-0 items-center gap-1 tabular-nums">
              <ApprovedSign />
              <span aria-hidden>
                {done}/{screens.length}
              </span>
              <span className="sr-only">
                {APPROVED_LABEL}: {done} of {screens.length}
              </span>
            </span>
          )}
        </span>
      </button>
    </div>
  )
})
