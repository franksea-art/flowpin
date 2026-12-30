import type { ComponentProps } from 'react'
import { Button } from '@/components/ui/button'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import type { IconComponent } from '@/lib/icon-context'
import { cn } from '@/lib/utils'

interface CountedButtonProps extends Omit<ComponentProps<typeof Button>, 'children' | 'leadingIcon' | 'aria-label'> {
  icon: IconComponent
  label: string
  count?: number
  /** The name together with the number: a bare number next to a word tells a screen reader user nothing. */
  spoken: string
  /** An icon instead of the word, even on a wide screen. */
  short?: boolean
}

/** A top row button: a word and a number, or an icon and a number on a narrow screen. */
export function CountedButton({
  icon,
  label,
  count,
  spoken,
  short = false,
  variant = 'ghost',
  className,
  ...props
}: CountedButtonProps) {
  const worded = useCanvasUi().panels.docked && !short
  return (
    <Button
      type="button"
      variant={variant}
      leadingIcon={worded ? undefined : icon}
      aria-label={spoken}
      title={worded ? undefined : label}
      className={cn('px-2 tabular-nums', variant === 'ghost' && 'text-foreground', className)}
      {...props}
    >
      {worded && label}
      {/* Without the word, a zero next to the icon says nothing and takes room from the flow name. */}
      {count !== undefined && (worded || count > 0) && (
        <span className={cn(worded && 'ml-1.5 opacity-70')}>{count}</span>
      )}
    </Button>
  )
}
