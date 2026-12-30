import { useId, useMemo } from 'react'
import { Heading } from '@/components/heading'
import { canPlay } from '@/components/play/play-path'
import { Scroll } from '@/components/scroll'
import { useIsMac } from '@/components/ui/command-menu'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { useHotkey } from '@/hooks/use-hotkey'
import { KeyCaps } from '@/lib/key-cap'
import { capsOf, SHORTCUT_GROUPS, SHORTCUTS, spokenKeys, type Shortcut, type ShortcutGroup } from '@/lib/shortcuts'
import { SIDE_MIN } from '@/lib/side-width'
import { typeClass } from '@/lib/type-scale'
import { cn } from '@/lib/utils'
import { searchLabel } from './search-dialog'

const ALL: readonly Shortcut[] = Object.values(SHORTCUTS)

export function ShortcutsDialog() {
  const { canvas, dialog, setDialog, hasComments, panels } = useCanvasUi()
  const { iteration, canComment } = canvas
  const open = dialog === 'shortcuts'
  const playable = useMemo(() => iteration !== undefined && canPlay(iteration), [iteration])
  // Keys that do nothing here aren't listed: comments and “Looks good” need the right to comment, Play a transition,
  // the minimap and the column's edge a window wide enough to have them.
  const shown = ALL.filter(
    (shortcut) =>
      (canComment || (shortcut.group !== 'Comments' && shortcut !== SHORTCUTS.approve)) &&
      (playable || (shortcut.group !== 'Play' && shortcut !== SHORTCUTS.play)) &&
      (panels.docked || shortcut !== SHORTCUTS.minimap) &&
      (panels.side.limit.viewer > SIDE_MIN || shortcut !== SHORTCUTS.resizeColumn),
  )
  const groups = SHORTCUT_GROUPS.filter((group) => shown.some((shortcut) => shortcut.group === group))
  const labelOf = (shortcut: Shortcut) => (shortcut === SHORTCUTS.search ? searchLabel(hasComments) : shortcut.label)

  useHotkey(SHORTCUTS.shortcuts.keys, (event) => {
    event.preventDefault()
    setDialog(open ? undefined : 'shortcuts')
  })

  return (
    <Dialog open={open} onOpenChange={(next) => setDialog(next ? 'shortcuts' : undefined)}>
      {/* While the list is open, the keys it names don't act on the canvas behind it. */}
      <DialogContent size="lg" data-hotkeys-off className="flex max-h-9/10 flex-col p-0">
        <DialogHeader className="mb-0 px-6 pt-6 pb-2">
          <DialogTitle>{SHORTCUTS.shortcuts.label}</DialogTitle>
        </DialogHeader>
        <Scroll>
          <div className="flex flex-col gap-5 px-6 pt-2 pb-6">
            {groups.map((group) => (
              <ShortcutSection
                key={group}
                group={group}
                shortcuts={shown.filter((shortcut) => shortcut.group === group)}
                labelOf={labelOf}
              />
            ))}
          </div>
        </Scroll>
      </DialogContent>
    </Dialog>
  )
}

interface ShortcutSectionProps {
  group: ShortcutGroup
  shortcuts: readonly Shortcut[]
  labelOf: (shortcut: Shortcut) => string
}

function ShortcutSection({ group, shortcuts, labelOf }: ShortcutSectionProps) {
  const mac = useIsMac()
  const id = useId()
  return (
    <section aria-labelledby={id}>
      <Heading as="h3" id={id} className="pb-1">
        {group}
      </Heading>
      <ul className={cn('flex flex-col', typeClass('body'))}>
        {shortcuts.map((shortcut) => (
          <li key={shortcut.label} className="flex items-center justify-between gap-4 py-1.5">
            <span className="min-w-0 text-pretty text-muted-foreground">{labelOf(shortcut)}</span>
            <span className="flex shrink-0 gap-1">
              <KeyCaps aria-hidden keys={capsOf(shortcut, mac)} />
              <span className="sr-only">{spokenKeys(shortcut, mac)}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
