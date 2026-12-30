import { AnimatePresence, motion, useIsPresent } from 'motion/react'
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { Plaque } from '@/components/plaque'
import { ResizeHandle } from '@/components/resize-handle'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import type { PanelName } from '@/hooks/use-panels'
import { sideCss } from '@/lib/side-width'
import { spring } from '@/lib/springs'
import { cn } from '@/lib/utils'

// The comment panel's width beside the canvas is the right column's: set inline, see PanelBody.
const SIDE: Record<PanelName, { className: string; shift: number }> = {
  flows: { className: 'lg:right-auto lg:w-62', shift: -8 },
  comments: { className: 'ml-auto lg:left-auto lg:max-w-none', shift: 8 },
}

/** A panel beside the canvas. On a narrow screen it's nearly full width, between the top and bottom rows. */
export function SidePanel({ name, open, children }: { name: PanelName; open: boolean; children: ReactNode }) {
  return <AnimatePresence initial={false}>{open && <PanelBody name={name}>{children}</PanelBody>}</AnimatePresence>
}

function PanelBody({ name, children }: { name: PanelName; children: ReactNode }) {
  const root = useRef<HTMLElement>(null)
  const present = useIsPresent()
  const { panels } = useCanvasUi()
  const { className, shift } = SIDE[name]
  const column = name === 'comments' && panels.docked
  const limit = panels.side.limit.canvas

  // Closed from inside: focus moves to the button that opens the panel instead of getting lost.
  useLayoutEffect(() => {
    if (present || !root.current?.contains(document.activeElement)) return
    document.querySelector<HTMLElement>(`[data-panel-toggle="${name}"]`)?.focus()
  }, [present, name])

  return (
    <motion.aside
      ref={root}
      data-panel={name}
      inert={!present}
      initial={{ opacity: 0, x: shift }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: shift, transition: spring.moderate.exit }}
      transition={spring.moderate}
      style={column ? { width: sideCss(limit) } : undefined}
      className={cn(
        'absolute inset-x-3 top-16 bottom-16 z-20 max-w-90 lg:bottom-3 lg:pointer-fine:top-14',
        className,
      )}
    >
      <Plaque className="flex h-full flex-col overflow-hidden">{children}</Plaque>
      {column && <ResizeHandle limit={limit} />}
    </motion.aside>
  )
}
