import { useEffect, useEffectEvent } from 'react'
import { isMacPlatform } from '@/components/ui/command-menu'
import { matchesCombo } from '@/lib/match-combo'

const IGNORE =
  'input, textarea, select, [contenteditable], [role="menu"], [role="alertdialog"], [data-composer], [data-hotkeys-off]'

const MAC = isMacPlatform()

interface HotkeyOptions {
  /** Catch the key before anyone else: a Base UI popup swallows arrows, Home and End, so they never reach the window. */
  capture?: boolean
  /** Keep answering while the key is held, as zoom does. */
  repeat?: boolean
  /** Answer in text fields and menus too. Only for combos with ⌘ or Ctrl: typing never produces them. */
  anywhere?: boolean
}

/** A text field, a menu or a dialog that asked for quiet: keys there belong to them. */
export function hotkeysOff(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(IGNORE) !== null
}

/** Whether the press is one of the combos, on the platform the page runs on. */
export function pressed(event: KeyboardEvent, combos: readonly string[]): boolean {
  return combos.some((combo) => matchesCombo(event, combo, MAC))
}

/** One combo, or several that do the same. Silent in text fields and menus. */
export function useHotkey(
  keys: string | readonly string[],
  run: (event: KeyboardEvent) => void,
  { capture = false, repeat = false, anywhere = false }: HotkeyOptions = {},
): void {
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || (event.repeat && !repeat)) return
    if (!pressed(event, typeof keys === 'string' ? [keys] : keys)) return
    if (!anywhere && hotkeysOff(event.target)) return
    run(event)
  })

  useEffect(() => {
    window.addEventListener('keydown', onKeyDown, { capture })
    return () => window.removeEventListener('keydown', onKeyDown, { capture })
  }, [capture])
}
