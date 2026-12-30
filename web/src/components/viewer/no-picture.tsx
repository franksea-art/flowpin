import { nodeIcon } from '@/components/canvas/node-labels'
import { Heading } from '@/components/heading'
import { typeClass } from '@/lib/type-scale'
import { cn } from '@/lib/utils'
import type { PlacedNode } from '@shared/schema'

/** A node with nothing captured, shown large: its kind, title and description in place of a screenshot. */
export function NoPicture({ node, caption }: { node: PlacedNode; caption?: string }) {
  const Glyph = nodeIcon(node)
  return (
    <div className="m-auto flex w-full max-w-md flex-col items-center gap-2 text-center">
      <Glyph aria-hidden size={20} stroke={1.5} className="text-muted-foreground" />
      {caption && <p className={cn('text-muted-foreground', typeClass('caption'))}>{caption}</p>}
      <Heading as="p" size="title" className="max-w-full text-balance wrap-break-word">
        {node.title}
      </Heading>
      {node.description && (
        <p className={cn('max-w-full whitespace-pre-wrap wrap-break-word text-muted-foreground', typeClass('body'))}>
          {node.description}
        </p>
      )}
    </div>
  )
}
