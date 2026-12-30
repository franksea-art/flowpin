import type { ComponentProps } from 'react'
import { Button } from '@/components/ui/button'
import { Tooltip, type TooltipSide } from '@/components/ui/tooltip'
import { ariaKeyShortcuts } from '@/lib/key-cap'
import { useSizeVariant } from '@/lib/size-context'
import { cn } from '@/lib/utils'

interface IconButtonProps extends Omit<ComponentProps<typeof Button>, 'aria-label' | 'title' | 'size' | 'shortcut'> {
  label: string
  shortcut?: string
  side?: TooltipSide
}

export function IconButton({
  label,
  shortcut,
  side = 'bottom',
  variant = 'ghost',
  active,
  className,
  ...props
}: IconButtonProps) {
  const compact = useSizeVariant() === 'compact'
  return (
    <Tooltip content={label} shortcut={shortcut} side={side}>
      <Button
        type="button"
        variant={variant}
        size={compact ? 'icon-compact' : 'icon'}
        active={active}
        aria-label={label}
        aria-keyshortcuts={shortcut && ariaKeyShortcuts(shortcut)}
        className={cn(active && variant === 'ghost' && 'text-foreground', className)}
        {...props}
      />
    </Tooltip>
  )
}
