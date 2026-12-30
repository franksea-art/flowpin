import { AlertDialog } from '@base-ui/react/alert-dialog'
import { motion } from 'motion/react'
import { useState, type ReactElement } from 'react'
import { Heading } from '@/components/heading'
import { Button } from '@/components/ui/button'
import { usePopupExit } from '@/hooks/use-popup-exit'
import { Elevated } from '@/lib/elevated'
import { useShape } from '@/lib/shape-context'
import { SizeProvider, typeClass } from '@/lib/size-context'
import { spring } from '@/lib/springs'
import { cn } from '@/lib/utils'

interface ConfirmDeleteProps {
  title: string
  description: string
  onConfirm: () => void
  /** The button that opens the question. */
  children: ReactElement
}

export function ConfirmDelete({ title, description, onConfirm, children }: ConfirmDeleteProps) {
  const [open, setOpen] = useState(false)
  const { actionsRef, rootOpen, change, finish } = usePopupExit(open, (next) => setOpen(next), spring.slow)
  const shape = useShape()
  const transition = open ? spring.slow : spring.slow.exit

  return (
    <AlertDialog.Root open={rootOpen} onOpenChange={change} actionsRef={actionsRef}>
      <AlertDialog.Trigger render={children} />
      <AlertDialog.Portal>
        <AlertDialog.Backdrop
          className="fixed inset-0 z-(--z-popover) bg-black/40 dark:bg-black/80"
          render={<motion.div initial={{ opacity: 0 }} animate={{ opacity: open ? 1 : 0 }} transition={transition} />}
        />
        <AlertDialog.Popup
          className="fixed inset-4 z-(--z-popover) m-auto h-fit max-w-sm outline-none"
          render={
            <motion.div
              initial={{ opacity: 0, scale: 0.97 }}
              animate={open ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.97 }}
              transition={transition}
              onAnimationComplete={() => {
                if (!open) finish()
              }}
            />
          }
        >
          <Elevated offset={4} className={cn('p-6 text-foreground', shape.container)}>
            <AlertDialog.Title render={<Heading size="title" variant="default" className="text-balance" />}>
              {title}
            </AlertDialog.Title>
            <AlertDialog.Description className={cn('mt-2 text-pretty text-muted-foreground', typeClass('body'))}>
              {description}
            </AlertDialog.Description>
            <SizeProvider size="default">
              <div className="mt-6 flex justify-end gap-2">
                <AlertDialog.Close render={<Button type="button" variant="ghost" />}>Cancel</AlertDialog.Close>
                <AlertDialog.Close render={<Button type="button" variant="destructive" />} onClick={onConfirm}>
                  Delete
                </AlertDialog.Close>
              </div>
            </SizeProvider>
          </Elevated>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
