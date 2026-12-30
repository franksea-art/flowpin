import type { ReactNode } from 'react'
import { typeClass } from '@/lib/type-scale'
import { cn } from '@/lib/utils'
import { Heading } from './heading'
import { Logo } from './logo'

interface EmptyStateProps {
  title: string
  /** A smaller mark, for the side panel. */
  compact?: boolean
  children?: ReactNode
}

export function EmptyState({ title, compact = false, children }: EmptyStateProps) {
  return (
    <div
      className={cn(
        'mx-auto flex max-w-sm flex-col items-center gap-3 px-4 py-10 text-center text-muted-foreground',
        typeClass('body'),
      )}
    >
      <Logo className={cn('shrink-0', compact ? 'mb-1 size-10' : 'mb-2 size-14')} />
      <Heading size="subtitle" variant="default" className="text-balance text-foreground">
        {title}
      </Heading>
      {children}
    </div>
  )
}
