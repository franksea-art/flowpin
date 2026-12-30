import { createContext, use, useRef, type ComponentProps, type ReactNode } from 'react'
import { FluidHoverHighlight } from '@/components/fluid-hover-highlight'
import { useFluidHover, useRegisterFluidHoverItem, type UseFluidHoverReturn } from '@/hooks/use-fluid-hover'
import { useShape } from '@/lib/shape-context'
import { cn } from '@/lib/utils'

const RegisterContext = createContext<UseFluidHoverReturn['registerItem'] | undefined>(undefined)

/** A list with one shared highlight that slides between rows. The list markup itself belongs to whoever renders it. */
export function FluidList({ className, children }: { className?: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null)
  const hover = useFluidHover(root, { gapClick: false })
  const shape = useShape()
  return (
    <div ref={root} className={cn('relative', className)} {...hover.handlers}>
      <FluidHoverHighlight hover={hover} className={shape.bg} />
      <RegisterContext value={hover.registerItem}>{children}</RegisterContext>
    </div>
  )
}

interface FluidRowProps extends ComponentProps<'button'> {
  /** The row's position in the whole list, counting groups in order. */
  index: number
  selected?: boolean
}

export function FluidRow({ index, selected = false, className, ...props }: FluidRowProps) {
  const row = useRef<HTMLButtonElement>(null)
  const shape = useShape()
  useRegisterFluidHoverItem(use(RegisterContext), index, row)
  return (
    <button
      ref={row}
      type="button"
      className={cn(
        'relative flex w-full cursor-pointer text-left focus-visible:-outline-offset-1',
        selected && 'bg-active',
        shape.item,
        className,
      )}
      {...props}
    />
  )
}
