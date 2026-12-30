import { Heading } from '@/components/heading'
import { useNodeClick } from '@/hooks/use-node-click'
import { typeClass } from '@/lib/type-scale'
import { cn } from '@/lib/utils'
import type { NodeKind, PlacedNode } from '@shared/schema'
import { ChangeMark } from './change-mark'
import { nodeIcon } from './node-labels'

const LINE = 20
/** Border, padding, the node kind caption and a one-line title. */
const CHROME = 66

export const KIND_CAPTION: Record<NodeKind, string> = {
  screen: 'Screen',
  decision: 'Decision',
  note: 'Not captured yet',
  external: 'External service',
}

/** A node without a screenshot: a screen not captured yet, or an external service. */
export function NoteCard({ node }: { node: PlacedNode }) {
  const { label, onClick } = useNodeClick(node)
  const Glyph = nodeIcon(node)

  return (
    <button
      type="button"
      data-note
      aria-label={label}
      title={node.title}
      onClick={onClick}
      className={cn(
        'flex size-full cursor-pointer flex-col rounded-lg border border-edge/60 bg-surface-2 p-3 text-left text-foreground focus-inset hover:bg-surface-3',
        node.kind === 'note' && 'border-dashed',
      )}
    >
      <span className={cn('flex w-full items-center gap-1.5 text-muted-foreground', typeClass('caption'))}>
        <Glyph aria-hidden size={14} stroke={1.5} className="shrink-0" />
        <span className="mr-auto">{KIND_CAPTION[node.kind]}</span>
        <ChangeMark node={node} />
      </span>
      <Heading as="span" size="subtitle" className="mt-1 line-clamp-1 w-full wrap-break-word">
        {node.title}
      </Heading>
      {node.description && (
        <span
          style={{ WebkitLineClamp: Math.max(1, Math.floor((node.height - CHROME) / LINE)) }}
          className={cn('line-clamp-1 w-full wrap-break-word text-muted-foreground', typeClass('body'))}
        >
          {node.description}
        </span>
      )}
    </button>
  )
}
