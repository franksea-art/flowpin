import type { ComponentProps } from 'react'
import { ScrollArea } from '@/components/ui/scroll-area'
import { cn } from '@/lib/utils'

/** Scrolling inside a panel. */
export function Scroll({ className, ...props }: ComponentProps<typeof ScrollArea>) {
  return (
    <ScrollArea
      // On touch screens the library gives the region a role description of its own; screen readers don't need it.
      aria-roledescription={undefined}
      className={cn('min-h-0 flex-1', className)}
      // The inner wrapper sizes to its content: a long word would stretch the list wider than the panel.
      viewportClassName="[&>div[style]]:block! [&>div[style]]:min-w-0!"
      {...props}
    />
  )
}
