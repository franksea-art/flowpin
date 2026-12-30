import { IconPlayerPlay, IconRoute, IconX } from '@tabler/icons-react'
import { useMemo } from 'react'
import { countOf } from '@/components/format'
import { IconButton } from '@/components/icon-button'
import { menuIcon } from '@/components/menu-icon'
import { Plaque } from '@/components/plaque'
import { screenOrder } from '@/components/shell/screen-tree'
import { Button } from '@/components/ui/button'
import { Tooltip } from '@/components/ui/tooltip'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { useHotkey } from '@/hooks/use-hotkey'
import { ariaKeyShortcuts } from '@/lib/key-cap'
import { SHORTCUTS, useShortcutText } from '@/lib/shortcuts'
import { useSize } from '@/lib/size-context'
import { cn } from '@/lib/utils'
import type { Iteration } from '@shared/schema'
import { canPlay, startOf } from './play-path'

const PLAY_HINT = 'Go through the flow screen by screen, as its user would'

/** Starts Play from a node, or from the start of the flow. Unset for a flow without transitions: there is nothing to go through. */
export function usePlayStart(iteration: Iteration | undefined): ((from?: string, opener?: HTMLElement) => void) | undefined {
  const { startPlay } = useCanvasUi()
  const playable = useMemo(() => iteration !== undefined && canPlay(iteration), [iteration])
  if (!iteration || !playable) return undefined
  return (from, opener) => {
    const nodeId = startOf(iteration, screenOrder(iteration), from)
    if (nodeId) startPlay(nodeId, opener)
  }
}

/** The way into Play at the bottom of the free canvas, and after a pass, what it went through and how to hide it. */
export function PlayLauncher({ iteration }: { iteration: Iteration }) {
  const { panels, commentMode, play, played, clearPlayed, viewerNode } = useCanvasUi()
  const start = usePlayStart(iteration)
  const keys = useShortcutText()
  const size = useSize()
  const shortcut = keys(SHORTCUTS.play)
  const { covered, map } = panels
  // A panel over the canvas on a narrow screen, or the comment mode hint in the same place: the button waits.
  const hidden = commentMode || (!panels.docked && (panels.flows || panels.comments))
  const screens = useMemo(() => {
    if (!played) return 0
    return iteration.nodes.filter((node) => played.nodes.has(node.id) && node.kind !== 'decision').length
  }, [iteration, played])
  const path = `Your path: ${countOf(screens, 'screen', 'screens')}`

  useHotkey(SHORTCUTS.play.keys, (event) => {
    // In comment mode the button is hidden, and the key keeps quiet with it.
    if (!start || play || viewerNode || commentMode) return
    event.preventDefault()
    start()
  })

  if (!start) return null
  return (
    <>
      {/* Mounted from the start: a status region that appears together with its text isn't read out. */}
      <span role="status" className="sr-only">
        {played ? `Your path is marked on the canvas: ${countOf(screens, 'screen', 'screens')}.` : ''}
      </span>
      {!hidden && (
        <div
          style={{ left: map ? map.left + map.width : covered.left, right: panels.coveredRight }}
          // Above the tool row on a narrow screen and above the zoom plaque on a wide one: neither covers the other.
          className="pointer-events-none absolute inset-x-0 bottom-16 z-10 flex justify-center px-3 lg:pointer-fine:bottom-14"
        >
          <Plaque role="group" aria-label="Play" className="pointer-events-auto flex min-w-0 items-center gap-1 p-1">
            {played && (
              <>
                <span
                  className={cn('flex min-w-0 items-center gap-1.5 pl-2 text-muted-foreground', size.type.caption)}
                >
                  <IconRoute aria-hidden size={14} stroke={1.5} className="shrink-0" />
                  <span title={path} className="truncate">
                    {path}
                  </span>
                </span>
                <IconButton label="Hide your path" side="top" onClick={clearPlayed}>
                  <IconX />
                </IconButton>
              </>
            )}
            <Tooltip content={PLAY_HINT} shortcut={shortcut} side="top">
              <Button
                type="button"
                variant="ghost"
                leadingIcon={menuIcon(IconPlayerPlay)}
                aria-haspopup="dialog"
                aria-keyshortcuts={ariaKeyShortcuts(shortcut)}
                onClick={(event) => start(undefined, event.currentTarget)}
                className="shrink-0 px-2 text-foreground"
              >
                {played ? 'Play again' : 'Play'}
              </Button>
            </Tooltip>
          </Plaque>
        </div>
      )}
    </>
  )
}
