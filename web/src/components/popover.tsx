import { Popover as PopoverPrimitive } from '@base-ui/react/popover'
import { motion } from 'motion/react'
import type { ComponentProps, ReactElement, ReactNode } from 'react'
import { useDense } from '@/hooks/use-media-query'
import { usePopupExit } from '@/hooks/use-popup-exit'
import { Elevated } from '@/lib/elevated'
import { popupMotionClass, PopupShield } from '@/lib/popup'
import { usePopupShape } from '@/lib/shape-context'
import { SizeProvider } from '@/lib/size-context'
import { spring } from '@/lib/springs'
import { cn } from '@/lib/utils'

type PositionerProps = ComponentProps<typeof PopoverPrimitive.Positioner>
type PopupProps = ComponentProps<typeof PopoverPrimitive.Popup>

interface PopoverProps
  extends Pick<PositionerProps, 'anchor' | 'side' | 'align' | 'sideOffset' | 'collisionPadding' | 'sticky'>,
    Pick<PopupProps, 'initialFocus' | 'finalFocus'> {
  open: boolean
  /** details.cancel() keeps it open. */
  onOpenChange: (open: boolean, details: PopoverPrimitive.Root.ChangeEventDetails) => void
  label: string
  /** The button that opens the popover. Without it, pass an anchor. */
  trigger?: ReactElement
  className?: string
  children: ReactNode
  'data-composer'?: boolean
}

const hidden = { opacity: 0, y: 'var(--popup-enter-y)', scaleY: 0.96 }
const shown = { opacity: 1, y: 0, scaleY: 1 }

export function Popover({
  open,
  onOpenChange,
  label,
  trigger,
  anchor,
  side = 'bottom',
  align = 'start',
  sideOffset = 6,
  collisionPadding = 12,
  sticky,
  initialFocus,
  finalFocus,
  className,
  children,
  'data-composer': composer,
}: PopoverProps) {
  const dense = useDense()
  const shape = usePopupShape()
  const { actionsRef, rootOpen, change, finish } = usePopupExit(open, onOpenChange, spring.fast)

  return (
    <PopoverPrimitive.Root open={rootOpen} onOpenChange={change} actionsRef={actionsRef}>
      {trigger && <PopoverPrimitive.Trigger render={trigger} />}
      {trigger && <PopupShield open={open} />}
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Positioner
          anchor={anchor}
          side={side}
          align={align}
          sideOffset={sideOffset}
          collisionPadding={collisionPadding}
          sticky={sticky}
          className="z-(--z-popover)"
        >
          <PopoverPrimitive.Popup
            aria-label={label}
            data-composer={composer}
            initialFocus={initialFocus}
            finalFocus={finalFocus}
            className={cn('outline-none', popupMotionClass)}
            render={
              <motion.div
                initial={hidden}
                animate={open ? shown : hidden}
                transition={open ? spring.fast : spring.fast.exit}
                onAnimationComplete={() => {
                  if (!open) finish()
                }}
              />
            }
          >
            <Elevated
              offset={2}
              shadowLevel={5}
              className={cn(
                'max-h-(--available-height) max-w-(--available-width) overflow-y-auto text-foreground dark:ring-1 dark:ring-border',
                shape.container,
                className,
              )}
            >
              <SizeProvider size={dense ? 'compact' : 'default'}>{children}</SizeProvider>
            </Elevated>
          </PopoverPrimitive.Popup>
        </PopoverPrimitive.Positioner>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  )
}
