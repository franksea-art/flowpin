import { IconFlask } from '@tabler/icons-react'
import { useId, type CSSProperties } from 'react'
import { NodePins } from '@/components/comments/pin-layer'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { useNodeClick } from '@/hooks/use-node-click'
import { typeClass } from '@/lib/type-scale'
import { cn } from '@/lib/utils'
import { CARD_HEADER } from '@shared/layout'
import type { PlacedNode } from '@shared/schema'
import { ApprovedMark } from './approved-mark'
import { ChangeMark, MarkStandIn } from './change-mark'
import { DESCRIPTION_FROM, labelFrom, wordsFrom } from './description-room'
import { Mark } from './mark'
import { FIXTURE_LABEL } from './node-labels'
import { NodeStateLabel } from './node-state-label'
import { shownVersion } from './screen-version'
import { ThemeMark } from './theme-mark'
import { useApproval } from './use-approval'

/**
 * The label above the screenshot, in the band the server reserved: the title with its marks and the description below.
 * Its size on screen is fixed and its width never exceeds the screenshot. At small zoom the label is gone, the pins stay.
 */
export function CardHeader({ node }: { node: PlacedNode }) {
  const { label, onClick } = useNodeClick(node)
  const { screenTheme } = useCanvasUi()
  const approved = useApproval().approved.has(node.id)
  const { capture } = shownVersion(node, screenTheme)
  const descriptionId = useId()

  return (
    <div className="absolute inset-x-0 top-0" style={{ height: CARD_HEADER }}>
      <div
        style={
          {
            width: `calc(${node.width}px * var(--canvas-zoom, 1))`,
            '--label-from': labelFrom(node.width),
          } as CSSProperties
        }
        className="absolute bottom-0 left-0 flex origin-bottom-left items-start gap-2 unzoom"
      >
        <MarkStandIn node={node} approved={approved} />
        <button
          type="button"
          data-card-header
          aria-label={label}
          aria-describedby={node.description ? descriptionId : undefined}
          title={node.title}
          onClick={onClick}
          style={{ '--word-from': wordsFrom(node.width) } as CSSProperties}
          className={cn(
            typeClass('caption'),
            'min-w-0 flex-1 origin-bottom-left cursor-pointer text-left whitespace-nowrap text-muted-foreground canvas-label hover:text-foreground',
          )}
        >
          <span className="flex h-6 gap-x-2 overflow-hidden leading-6">
            {/* The title takes what the marks leave, but no more than its own length, so the marks sit right after it. */}
            <span className="max-w-max min-w-8 flex-1 truncate text-foreground">{node.title}</span>
            {/* The verdict comes first after the title: on a narrow card the marks at the end are cut off first. */}
            {approved && <ApprovedMark />}
            <NodeStateLabel state={node.state} />
            <ChangeMark node={node} />
            <ThemeMark node={node} />
            {capture?.fixture && <Mark lead={<IconFlask aria-hidden size={12} stroke={1.5} />} label={FIXTURE_LABEL} />}
          </span>
          {node.description && (
            <span
              id={descriptionId}
              title={node.description}
              style={{ '--second-line-from': DESCRIPTION_FROM[node.branchId ? 'branch' : 'spine'] } as CSSProperties}
              className="block -translate-y-1 truncate canvas-second-line"
            >
              {node.description}
            </span>
          )}
        </button>
        {/* Same height as the title line: the pin is taller and must grow upward instead of pushing the label. */}
        <NodePins node={node} place="canvas" className="h-6 shrink-0 items-end pb-1" />
      </div>
    </div>
  )
}
