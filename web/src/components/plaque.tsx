import type { ComponentProps } from 'react'
import { useDense } from '@/hooks/use-media-query'
import { Elevated } from '@/lib/elevated'
import { useShape } from '@/lib/shape-context'
import { SizeProvider } from '@/lib/size-context'
import { cn } from '@/lib/utils'

/** A plaque floating over the canvas: a panel, a row of buttons, a notice. */
export function Plaque({ className, children, ...props }: ComponentProps<'div'>) {
  const dense = useDense()
  const shape = useShape()
  return (
    <Elevated
      offset={1}
      shadowLevel={5}
      className={cn('text-foreground dark:ring-1 dark:ring-border', shape.container, className)}
      {...props}
    >
      <SizeProvider size={dense ? 'compact' : 'default'}>{children}</SizeProvider>
    </Elevated>
  )
}
