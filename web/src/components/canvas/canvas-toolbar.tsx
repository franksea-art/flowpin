import { useViewportStore } from '@xyflow/react'
import {
  IconFocus2,
  IconKeyboard,
  IconLayoutSidebar,
  IconMap2,
  IconMessageCirclePlus,
  IconMinus,
  IconMoon,
  IconPlus,
  IconPointer,
  IconSun,
} from '@tabler/icons-react'
import { useTheme } from 'next-themes'
import { flushSync } from 'react-dom'
import { IconButton } from '@/components/icon-button'
import { Plaque } from '@/components/plaque'
import { SearchButton } from '@/components/shell/search-dialog'
import { Button } from '@/components/ui/button'
import type { TooltipSide } from '@/components/ui/tooltip'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { useMediaQuery } from '@/hooks/use-media-query'
import type { Covered } from '@/hooks/use-panels'
import { isShared } from '@/lib/api'
import { SHORTCUTS, useShortcutText } from '@/lib/shortcuts'
import { typeClass } from '@/lib/type-scale'
import { cn } from '@/lib/utils'
import type { Iteration } from '@shared/schema'
import { buildFlow, flowBounds } from './build-flow'

/** Tools: on a wide screen a column next to the left panel, on a narrow one a single row with the zoom at the bottom. */
export function CanvasToolbar({ iteration }: { iteration: Iteration }) {
  const { panels } = useCanvasUi()
  const fitsTheme = useMediaQuery('(min-width: 22rem)')

  if (!panels.docked) {
    return (
      <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10 flex justify-center">
        <Plaque role="group" aria-label="Canvas" className="pointer-events-auto flex items-center gap-0.5 p-1">
          <FlowsButton side="top" />
          <ModeSwitch side="top" />
          <FitButton side="top" iteration={iteration} />
          <ZoomControls side="top" />
          {fitsTheme && <ThemeButton side="top" />}
        </Plaque>
      </div>
    )
  }
  return (
    <Plaque
      role="group"
      aria-label="Tools"
      className={cn(
        'absolute top-16 z-10 flex flex-col gap-1 p-1 lg:pointer-fine:top-14',
        panels.flows ? 'left-67' : 'left-3',
      )}
    >
      {!panels.flows && <FlowsButton side="right" />}
      <ModeSwitch side="right" vertical />
      <FitButton side="right" iteration={iteration} />
      <SearchButton side="right" />
    </Plaque>
  )
}

/** Zoom, minimap and theme in the bottom corner. On a narrow screen there is no minimap and the rest joins the tool row. */
export function ZoomPlaque() {
  const { panels } = useCanvasUi()
  if (!panels.docked) return null
  return (
    <Plaque
      role="group"
      aria-label="Zoom, minimap and theme"
      style={panels.comments ? { right: `calc(${panels.coveredRight} + 8px)` } : undefined}
      className="absolute right-3 bottom-3 z-10 flex items-center gap-1 p-1"
    >
      <ZoomControls side="top" />
      <MapButton side="top" />
      <ThemeButton side="top" />
      <ShortcutsButton side="top" />
    </Plaque>
  )
}

/** Without a keyboard the list is no use, so a touch screen doesn't show the button. */
function ShortcutsButton({ side }: { side: TooltipSide }) {
  const { setDialog } = useCanvasUi()
  const keys = useShortcutText()
  return (
    <IconButton
      label={SHORTCUTS.shortcuts.label}
      shortcut={keys(SHORTCUTS.shortcuts)}
      side={side}
      aria-haspopup="dialog"
      className="pointer-coarse:hidden"
      onClick={() => setDialog('shortcuts')}
    >
      <IconKeyboard />
    </IconButton>
  )
}

interface CommentModeHintProps {
  /** What the panels cover: the hint sits at the bottom of the free area. */
  covered?: Pick<Covered, 'left' | 'bottom'> & { right: string }
  /** How to comment on the whole screen: differs between the canvas and the viewer. */
  whole: string
}

/** Comment mode hint at the bottom of the free part of the canvas. */
export function CommentModeHint({ covered, whole }: CommentModeHintProps) {
  return (
    <div
      style={{ left: covered?.left, right: covered?.right, bottom: covered?.bottom }}
      className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex justify-center p-2"
    >
      <CommentModeNote whole={whole} fingerDraws />
    </div>
  )
}

interface CommentModeNoteProps {
  whole: string
  /** A finger drags out an area. In the viewer it scrolls the screenshot, so on a touch screen the note doesn't promise it. */
  fingerDraws?: boolean
  className?: string
}

/** The hint itself, without placement: the screen reader region is always there, its text only in comment mode. */
export function CommentModeNote({ whole, fingerDraws = false, className }: CommentModeNoteProps) {
  const { commentMode } = useCanvasUi()
  return (
    <div role="status" className={cn('flex max-w-full justify-center', commentMode && className)}>
      {commentMode && (
        <Plaque className={cn('max-w-md px-3 py-2 text-pretty', typeClass('caption'))}>
          Click a screen to place a pin
          <span className={cn(!fingerDraws && 'pointer-coarse:hidden')}>, or drag to select an area</span>. {whole}{' '}
          <span className="pointer-coarse:hidden">Press Esc to exit.</span>
          <span className="hidden pointer-coarse:inline">To exit, tap “View”.</span>
        </Plaque>
      )}
    </div>
  )
}

export function ModeSwitch({ side, vertical = false }: { side: TooltipSide; vertical?: boolean }) {
  const { canvas, commentMode, setCommentMode } = useCanvasUi()
  const keys = useShortcutText()
  if (isShared) return null
  return (
    <div role="group" aria-label="Mode" className={cn('flex gap-[inherit]', vertical && 'flex-col')}>
      <IconButton
        label="View"
        side={side}
        active={!commentMode}
        aria-pressed={!commentMode}
        onClick={() => setCommentMode(false)}
      >
        <IconPointer />
      </IconButton>
      <IconButton
        label="Comment"
        shortcut={keys(SHORTCUTS.commentMode)}
        side={side}
        active={commentMode}
        aria-pressed={commentMode}
        disabled={!canvas.canComment}
        onClick={() => setCommentMode(true)}
      >
        <IconMessageCirclePlus />
      </IconButton>
    </div>
  )
}

export function ThemeButton({ side }: { side: TooltipSide }) {
  const { resolvedTheme, setTheme } = useTheme()
  const keys = useShortcutText()
  const dark = resolvedTheme === 'dark'
  return (
    <IconButton
      label={dark ? 'Light theme' : 'Dark theme'}
      shortcut={keys(SHORTCUTS.theme)}
      side={side}
      onClick={() => setTheme(dark ? 'light' : 'dark')}
    >
      {dark ? <IconSun /> : <IconMoon />}
    </IconButton>
  )
}

function FlowsButton({ side }: { side: TooltipSide }) {
  const { canvas, panels } = useCanvasUi()
  if (!canvas.state?.flows.length) return null
  const content = isShared ? 'screens' : 'flows and screens'

  const toggle = () => {
    flushSync(() => panels.set('flows', !panels.flows))
    // In the column the button disappears once the panel opens, so focus moves to "Hide" in the panel itself.
    if (panels.docked) document.querySelector<HTMLElement>('[data-panel="flows"] [data-panel-hide]')?.focus()
  }
  return (
    <IconButton
      label={panels.flows ? `Hide ${content}` : `Show ${content}`}
      side={side}
      active={panels.flows}
      data-panel-toggle="flows"
      aria-expanded={panels.flows}
      onClick={toggle}
    >
      <IconLayoutSidebar />
    </IconButton>
  )
}

function MapButton({ side }: { side: TooltipSide }) {
  const { map, toggleMap } = useCanvasUi().panels
  const keys = useShortcutText()
  const shown = map !== undefined
  return (
    <IconButton
      label={shown ? 'Hide minimap' : 'Show minimap'}
      shortcut={keys(SHORTCUTS.minimap)}
      side={side}
      active={shown}
      aria-expanded={shown}
      onClick={toggleMap}
    >
      <IconMap2 />
    </IconButton>
  )
}

/** The whole flow as it stands, with collapsed branches folded. */
export function useFitFlow(iteration: Iteration): () => void {
  const { viewport, collapsedBranches } = useCanvasUi()
  return () => viewport.fit(flowBounds(buildFlow(iteration, collapsedBranches)))
}

function FitButton({ side, iteration }: { side: TooltipSide; iteration: Iteration }) {
  const fitFlow = useFitFlow(iteration)
  const keys = useShortcutText()
  return (
    <IconButton label={SHORTCUTS.fitFlow.label} shortcut={keys(SHORTCUTS.fitFlow)} side={side} onClick={fitFlow}>
      <IconFocus2 />
    </IconButton>
  )
}

function ZoomControls({ side }: { side: TooltipSide }) {
  const { viewport } = useCanvasUi()
  const keys = useShortcutText()
  const zoom = useViewportStore((state) => Math.round(state.transform[2] * 100))
  return (
    <>
      <IconButton label={SHORTCUTS.zoomOut.label} shortcut={keys(SHORTCUTS.zoomOut)} side={side} onClick={viewport.zoomOut}>
        <IconMinus />
      </IconButton>
      <Button
        type="button"
        variant="ghost"
        className="w-12 px-0 text-foreground tabular-nums"
        aria-label={`Zoom ${zoom}%. Reset to 100%`}
        onClick={viewport.zoomToFull}
      >
        {zoom}%
      </Button>
      <IconButton label={SHORTCUTS.zoomIn.label} shortcut={keys(SHORTCUTS.zoomIn)} side={side} onClick={viewport.zoomIn}>
        <IconPlus />
      </IconButton>
    </>
  )
}
