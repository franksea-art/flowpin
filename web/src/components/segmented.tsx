import { Toggle } from '@base-ui/react/toggle'
import { ToggleGroup } from '@base-ui/react/toggle-group'
import { IconCheck, type Icon } from '@tabler/icons-react'
import { motion } from 'motion/react'
import { useId } from 'react'
import { useShape } from '@/lib/shape-context'
import { useSize } from '@/lib/size-context'
import { spring } from '@/lib/springs'
import { cn } from '@/lib/utils'

const PAD = 2

interface SegmentedProps<T extends string> {
  label: string
  value: T
  options: readonly { value: T; label: string; icon?: Icon }[]
  onChange: (value: T) => void
  disabled?: boolean
  /**
   * quiet: the selected option gets a check, the background difference is barely visible in either theme.
   * solid: a light plate slides to the selected option. Only where the choice changes what is being written:
   * next to "Send to agent", another light plate would compete with it.
   */
  variant?: 'quiet' | 'solid'
}

/** Pick one of two or three. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
  variant = 'quiet',
}: SegmentedProps<T>) {
  const size = useSize()
  const shape = useShape()
  const plate = useId()
  const solid = variant === 'solid'
  return (
    <ToggleGroup
      aria-label={label}
      value={[value]}
      disabled={disabled}
      // Clicking the selected option again clears the selection and arrives as an empty list.
      onValueChange={([next]) => {
        if (next) onChange(next)
      }}
      // Button radius plus the p-0.5 padding: the track and button corners stay concentric.
      style={{ borderRadius: shape.bgRadius + PAD }}
      className="flex w-fit shrink-0 gap-0.5 bg-hover p-0.5"
    >
      {options.map(({ value: optionValue, label: optionLabel, icon: Glyph }) => (
        <Toggle
          key={optionValue}
          value={optionValue}
          className={cn(
            'inline-flex cursor-pointer items-center justify-center gap-1 whitespace-nowrap text-muted-foreground transition-colors duration-80 data-disabled:cursor-default data-disabled:opacity-50',
            solid
              ? 'relative isolate not-data-pressed:hover:text-foreground data-pressed:text-background'
              : 'hover:text-foreground data-pressed:bg-active data-pressed:text-foreground',
            size.segmentItem,
            'pointer-coarse:h-8',
            size.itemPx,
            size.type.caption,
            shape.item,
          )}
        >
          {solid && optionValue === value && (
            <motion.span
              aria-hidden
              layoutId={plate}
              transition={spring.moderate}
              className={cn('absolute inset-0 -z-10 bg-foreground', shape.item)}
            />
          )}
          {!solid && optionValue === value && <IconCheck aria-hidden size={12} stroke={2} />}
          {Glyph && <Glyph aria-hidden size={size.variant === 'compact' ? 12 : 14} stroke={1.5} className="shrink-0" />}
          {optionLabel}
        </Toggle>
      ))}
    </ToggleGroup>
  )
}
