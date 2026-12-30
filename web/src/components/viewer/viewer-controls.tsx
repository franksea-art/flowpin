import {
  IconArrowAutofitWidth,
  IconArrowsMaximize,
  IconArrowsMinimize,
  IconChevronLeft,
  IconChevronRight,
  type Icon,
} from '@tabler/icons-react'
import { useMemo, useState, type MouseEvent, type ReactNode, type Ref } from 'react'
import { CommentModeNote } from '@/components/canvas/canvas-toolbar'
import { cardHeaderOf } from '@/components/canvas/find-card'
import { IconButton } from '@/components/icon-button'
import { Plaque } from '@/components/plaque'
import { Segmented } from '@/components/segmented'
import { screenOrder } from '@/components/shell/screen-tree'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { NEW_COMMENT_TEXT } from '@/hooks/use-draft'
import { useHotkey } from '@/hooks/use-hotkey'
import type { ViewSize } from '@/lib/screen-size'
import { SHORTCUTS, useShortcutText } from '@/lib/shortcuts'
import { useSize } from '@/lib/size-context'
import { typeClass } from '@/lib/type-scale'
import { cn } from '@/lib/utils'
import type { Iteration, PlacedNode } from '@shared/schema'
import type { CompareView } from './compare'

/** show and Icon describe what a click will do. */
const SIZES: readonly { value: ViewSize; show: string; Icon: Icon }[] = [
  { value: 'fit', show: 'Fit to window', Icon: IconArrowsMinimize },
  { value: 'width', show: 'Fit to width', Icon: IconArrowAutofitWidth },
  { value: 'full', show: 'Actual size', Icon: IconArrowsMaximize },
]

const VIEWS: readonly { value: CompareView; label: string }[] = [
  { value: 'after', label: 'After' },
  { value: 'side', label: 'Side by side' },
  { value: 'swipe', label: 'Slider' },
]

/**
 * Where ← and → page through screens: on the viewer itself, the screenshot and this panel. Fields, tabs and toggles
 * have their own arrow keys, and pins and comments would vanish with the screen and take the focus with them.
 * "Looks good" is a toggle without arrows: from it, the next screen is one key away.
 */
const STEPS_BY_KEY =
  '[data-viewer], [data-viewer-scroll], [data-viewer-nav] button:not([aria-pressed]), [data-viewer-nav] [data-approve]'

interface ViewerSteps {
  index: number
  total: number
  /** "of 30", or "of 9 changed" when paging through changed screens only. */
  of: string
  onlyChanged: boolean
  /** Tells screen readers where we went: focus stays put, so they wouldn't notice on their own. */
  spoken: string
  step: (delta: -1 | 1) => void
}

/** Changed screens that have something to compare with, in screen list order. */
export function changedScreens(iteration: Iteration): PlacedNode[] {
  return screenOrder(iteration).filter((node) => node.change === 'changed' && node.asset)
}

/** Shows another screen in the open viewer. Returns false when a typed comment holds the viewer on this one. */
export function useMoveViewer(): (nodeId: string) => boolean {
  const { openViewer, viewerOpener, draft, draftPlace, texts } = useCanvasUi()
  return (nodeId) => {
    // A typed comment on this screen would be left behind the viewer: finish or cancel it first.
    if ((draftPlace === 'viewer' || draftPlace === 'panel') && texts.get(NEW_COMMENT_TEXT)?.trim()) {
      draft.nudge()
      return false
    }
    // On leaving the viewer, focus returns to the last screen shown.
    openViewer(nodeId, cardHeaderOf(nodeId) ?? viewerOpener.current ?? undefined)
    return true
  }
}

/** Neighbouring screens follow the screen list order: the main path, then the branches. */
export function useViewerSteps(node: PlacedNode): ViewerSteps {
  const { canvas, viewerNode, viewerScope } = useCanvasUi()
  const moveViewer = useMoveViewer()
  const { order, onlyChanged } = useMemo(() => {
    if (!canvas.iteration) return { order: [], onlyChanged: false }
    const changed = viewerScope === 'changed' ? changedScreens(canvas.iteration) : []
    // A new iteration arrived while paging through changed screens, and this screen is unchanged in it: page through all.
    return changed.some((item) => item.id === node.id)
      ? { order: changed, onlyChanged: true }
      : { order: screenOrder(canvas.iteration), onlyChanged: false }
  }, [canvas.iteration, viewerScope, node.id])
  const index = order.findIndex((item) => item.id === node.id)
  const of = onlyChanged ? `of ${order.length} changed` : `of ${order.length}`
  const [spoken, setSpoken] = useState('')

  const step = (delta: -1 | 1) => {
    const next = order[index + delta]
    if (!viewerNode || index < 0 || !next || !moveViewer(next.id)) return
    setSpoken(`${next.title}, ${index + delta + 1} ${of}`)
    // At the end this button gets disabled and focus would be lost, so it moves to the other one.
    const focused = document.activeElement
    const edge = delta < 0 ? index + delta === 0 : index + delta === order.length - 1
    if (edge && focused instanceof HTMLElement && focused.dataset.step === String(delta)) {
      focused.closest('[data-viewer-nav]')?.querySelector<HTMLElement>(`[data-step="${-delta}"]`)?.focus()
    }
  }

  const byKey = (delta: -1 | 1) => (event: KeyboardEvent) => {
    const { target } = event
    if (!viewerNode || !(target instanceof Element) || !target.matches(STEPS_BY_KEY)) return
    // At native size the screenshot is wider than the window, so the arrows scroll it sideways.
    if (target.matches('[data-viewer-scroll]') && target.scrollWidth > target.clientWidth) return
    event.preventDefault()
    step(delta)
  }
  // Listen before anyone else, or the viewer swallows the arrows. Elements with their own arrows are safe: they aren't in STEPS_BY_KEY.
  useHotkey(SHORTCUTS.previousScreen.keys, byKey(-1), { capture: true })
  useHotkey(SHORTCUTS.nextScreen.keys, byKey(1), { capture: true })

  return { index, total: index < 0 ? 0 : order.length, of, onlyChanged, spoken, step }
}

interface ViewerControlsProps {
  ref?: Ref<HTMLDivElement>
  steps: ViewerSteps
  /** Absent when the options are nearly the same and there is nothing to choose. */
  size?: SizeChoiceProps
  /** Absent when the screen didn't change or there is nothing to compare with. */
  compare?: { view: CompareView; views: CompareView[]; before: number; choose: (view: CompareView) => void }
  /**
   * How to comment on the whole screen in comment mode. When set, the mode hint sits above the panel, in the room
   * the viewer reserves for the panel, and doesn't cover the screenshot.
   */
  hint?: string
  /** "Looks good" and the review progress, next to the arrows: mark a screen, then go on. */
  review?: ReactNode
}

/**
 * When an option in a toggle is picked with the mouse, focus goes to the viewer, or ← and → would go to the toggle.
 * From the keyboard (detail = 0) focus stays: there the arrows switch options.
 */
function returnFocus(event: MouseEvent<HTMLElement>) {
  if (event.detail === 0 || !(event.target instanceof Element) || !event.target.closest('[aria-pressed]')) return
  event.currentTarget.closest<HTMLElement>('[data-viewer]')?.focus()
}

/** The panel under the screenshot: neighbouring screens, size and comparison with the previous iteration. */
export function ViewerControls({ ref, steps, size, compare, hint, review }: ViewerControlsProps) {
  const { index, total, of, onlyChanged, spoken, step } = steps
  const keys = useShortcutText()
  const navigates = total > 1
  const controls = navigates || size || compare || review

  return (
    <>
      <span role="status" className="sr-only">
        {spoken}
      </span>
      {(controls || hint !== undefined) && (
        <div ref={ref} className="pointer-events-none absolute inset-x-3 bottom-3 flex flex-col items-center">
          {hint !== undefined && <CommentModeNote whole={hint} className="mb-2" />}
          {controls && (
            <Plaque
              role="group"
              aria-label="Viewer"
              data-viewer-nav
              onClick={returnFocus}
              className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-x-2 gap-y-1 p-1"
            >
              {navigates && (
                <div className="flex items-center">
                  <IconButton
                    data-step={-1}
                    label={onlyChanged ? 'Previous changed screen' : 'Previous screen'}
                    shortcut={keys(SHORTCUTS.previousScreen)}
                    side="top"
                    disabled={index === 0}
                    onClick={() => step(-1)}
                  >
                    <IconChevronLeft />
                  </IconButton>
                  <span
                    className={cn(
                      'min-w-16 px-1 text-center whitespace-nowrap text-muted-foreground tabular-nums',
                      typeClass('body', 'compact'),
                    )}
                  >
                    {index + 1} {of}
                  </span>
                  <IconButton
                    data-step={1}
                    label={onlyChanged ? 'Next changed screen' : 'Next screen'}
                    shortcut={keys(SHORTCUTS.nextScreen)}
                    side="top"
                    disabled={index === total - 1}
                    onClick={() => step(1)}
                  >
                    <IconChevronRight />
                  </IconButton>
                </div>
              )}
              {review && <div className="flex items-center gap-1">{review}</div>}
              {size && <SizeChoice {...size} />}
              {compare && (
                <div className="flex items-center gap-2">
                  <CompareCaption before={compare.before} />
                  <Segmented
                    label={`Compare with iteration ${compare.before}`}
                    value={compare.view}
                    options={VIEWS.filter((option) => compare.views.includes(option.value))}
                    onChange={compare.choose}
                  />
                </div>
              )}
            </Plaque>
          )}
        </div>
      )}
    </>
  )
}

/** A quiet caption before "After / Side by side / Slider", at the same size. For the eyes only: the group already has a name for screen readers. */
function CompareCaption({ before }: { before: number }) {
  const size = useSize()
  return (
    <span aria-hidden className={cn('pl-1 whitespace-nowrap text-muted-foreground', size.type.caption)}>
      vs. iteration {before}
    </span>
  )
}

interface SizeChoiceProps {
  mode: ViewSize
  options: ViewSize[]
  choose: (size: ViewSize) => void
}

/** Screenshot size is rarely needed, so it's one button that cycles through the options. */
function SizeChoice({ mode, options, choose }: SizeChoiceProps) {
  const shown = SIZES.filter((option) => options.includes(option.value))
  const next = shown[(shown.findIndex((option) => option.value === mode) + 1) % shown.length]
  if (!next) return null
  return (
    <IconButton label={next.show} side="top" onClick={() => choose(next.value)}>
      <next.Icon />
    </IconButton>
  )
}
