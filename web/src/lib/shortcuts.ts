import { useIsMac } from '@/components/ui/command-menu'

export type ShortcutGroup = 'Canvas' | 'Comments' | 'Screen viewer' | 'Play'

export const SHORTCUT_GROUPS: readonly ShortcutGroup[] = ['Canvas', 'Comments', 'Screen viewer', 'Play']

export interface Shortcut {
  group: ShortcutGroup
  label: string
  /**
   * Combos by key position (KeyboardEvent.code), so another layout such as Russian keeps them: "Shift+Digit1", "Mod+KeyK".
   * Mod is ⌘ on a Mac and Ctrl elsewhere. A single character, such as "?" or "+", is matched by what the key types:
   * every layout puts it on a different key.
   */
  keys: readonly string[]
  /**
   * The caps to show when the first combo reads wrong: Equal types “=”, but people know zooming in as “+”.
   * A modifier here is named as in keys ("Alt") and shown for the platform.
   */
  caps?: readonly string[]
}

/** Every key the canvas answers to. The list of keys shows them in this order; hooks bind them from here. */
export const SHORTCUTS = {
  search: { group: 'Canvas', label: 'Search screens and comments', keys: ['Mod+KeyK'] },
  fitFlow: { group: 'Canvas', label: 'Zoom to fit', keys: ['Shift+Digit1'] },
  fitSelected: { group: 'Canvas', label: 'Zoom to the selected screen', keys: ['Shift+Digit2'] },
  // The signs come last, so the caps stay “+” and “−”. They are for layouts that put them on other keys, as German does.
  zoomIn: { group: 'Canvas', label: 'Zoom in', keys: ['Equal', 'Shift+Equal', 'NumpadAdd', '+'], caps: ['+'] },
  zoomOut: { group: 'Canvas', label: 'Zoom out', keys: ['Minus', 'NumpadSubtract', '-'] },
  hand: { group: 'Canvas', label: 'Move the canvas: hold and drag', keys: ['Space'] },
  approve: { group: 'Canvas', label: 'Mark the selected screen “Looks good”, or take the mark off', keys: ['KeyG'] },
  screenMenu: {
    group: 'Canvas',
    label: 'Menu of the focused screen: Looks good, Play from here, copy, download',
    keys: ['Shift+F10'],
  },
  play: { group: 'Canvas', label: 'Play the flow from its start', keys: ['KeyP'] },
  minimap: { group: 'Canvas', label: 'Show or hide the minimap', keys: ['KeyM'] },
  theme: { group: 'Canvas', label: 'Light or dark theme', keys: ['KeyD'] },
  resizeColumn: {
    group: 'Canvas',
    label: 'Widen or narrow the right column, with its edge focused',
    keys: ['ArrowLeft', 'ArrowRight'],
    caps: ['←', '→'],
  },
  shortcuts: { group: 'Canvas', label: 'Keyboard shortcuts', keys: ['?'] },
  commentMode: { group: 'Comments', label: 'Comment mode', keys: ['KeyC'] },
  movePoint: {
    group: 'Comments',
    label: 'Move the pin point',
    keys: ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'],
    caps: ['←', '↑', '→', '↓'],
  },
  stretchArea: {
    group: 'Comments',
    label: 'Stretch an area from the point',
    keys: ['Alt+ArrowRight', 'Alt+ArrowDown', 'Alt+ArrowLeft', 'Alt+ArrowUp'],
    caps: ['Alt', '←', '↑', '→', '↓'],
  },
  bigStep: {
    group: 'Comments',
    label: 'Move or stretch in bigger steps',
    keys: ['Shift+ArrowRight', 'Shift+ArrowDown', 'Shift+ArrowLeft', 'Shift+ArrowUp'],
    caps: ['Shift', '←', '↑', '→', '↓'],
  },
  placePin: { group: 'Comments', label: 'Place the pin or the area', keys: ['Enter'] },
  saveComment: { group: 'Comments', label: 'Save the comment', keys: ['Enter'] },
  newLine: { group: 'Comments', label: 'New line in a comment', keys: ['Shift+Enter'] },
  leaveCommentMode: { group: 'Comments', label: 'Leave comment mode', keys: ['Escape'] },
  previousScreen: { group: 'Screen viewer', label: 'Previous screen', keys: ['ArrowLeft'] },
  nextScreen: { group: 'Screen viewer', label: 'Next screen', keys: ['ArrowRight'] },
  closeViewer: { group: 'Screen viewer', label: 'Close the viewer', keys: ['Escape'] },
  playNext: {
    group: 'Play',
    label: 'Go on when there’s one way forward',
    keys: ['Enter', 'NumpadEnter', 'ArrowRight'],
    caps: ['↵', '→'],
  },
  playChoose: {
    group: 'Play',
    label: 'Pick a way by its number',
    // The digits typed first, with any Shift the layout needs, as French does; then the keys of the digit row.
    keys: [
      ...['1', '2', '3', '4', '5', '6', '7', '8', '9'],
      ...['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9'],
    ],
    caps: ['1–9'],
  },
  playBack: { group: 'Play', label: 'Back along your path', keys: ['ArrowLeft', 'Backspace'], caps: ['←', '⌫'] },
  playExit: { group: 'Play', label: 'Leave Play', keys: ['Escape'] },
} as const satisfies Record<string, Shortcut>

const MODIFIERS: Record<string, { mac: string; other: string; spokenMac: string; spoken: string }> = {
  Mod: { mac: '⌘', other: 'Ctrl', spokenMac: 'Command', spoken: 'Control' },
  Meta: { mac: '⌘', other: 'Win', spokenMac: 'Command', spoken: 'Windows' },
  Ctrl: { mac: '⌃', other: 'Ctrl', spokenMac: 'Control', spoken: 'Control' },
  Alt: { mac: '⌥', other: 'Alt', spokenMac: 'Option', spoken: 'Alt' },
  Shift: { mac: '⇧', other: 'Shift', spokenMac: 'Shift', spoken: 'Shift' },
}

const NAMED: Record<string, { cap: string; spoken: string }> = {
  Equal: { cap: '=', spoken: 'Equals' },
  Minus: { cap: '−', spoken: 'Minus' },
  NumpadAdd: { cap: '+', spoken: 'Plus' },
  NumpadSubtract: { cap: '−', spoken: 'Minus' },
  Slash: { cap: '/', spoken: 'Slash' },
  Space: { cap: 'Space', spoken: 'Space' },
  Escape: { cap: 'Esc', spoken: 'Escape' },
  Enter: { cap: '↵', spoken: 'Enter' },
  Backspace: { cap: '⌫', spoken: 'Backspace' },
  ArrowLeft: { cap: '←', spoken: 'Left arrow' },
  ArrowRight: { cap: '→', spoken: 'Right arrow' },
  ArrowUp: { cap: '↑', spoken: 'Up arrow' },
  ArrowDown: { cap: '↓', spoken: 'Down arrow' },
}

const SPOKEN_CAPS: Record<string, string> = { '+': 'Plus', '?': 'Question mark', '1–9': '1 to 9' }

function keyCap(code: string): string {
  return NAMED[code]?.cap ?? code.replace(/^(Key|Digit|Numpad)/, '')
}

/** One cap per key of the shown combo: “⇧ 1” on a Mac, “Shift 1” elsewhere. */
export function capsOf(shortcut: Shortcut, mac: boolean): string[] {
  if (shortcut.caps) return shortcut.caps.map((cap) => MODIFIERS[cap]?.[mac ? 'mac' : 'other'] ?? cap)
  const parts = (shortcut.keys[0] ?? '').split('+')
  const key = parts.pop() ?? ''
  const modifiers = parts.map((part) => MODIFIERS[part]?.[mac ? 'mac' : 'other'] ?? part)
  return [...modifiers, key === 'Enter' && !mac ? 'Enter' : keyCap(key)]
}

/** The shown combo as one string for a tooltip: “⇧1” on a Mac, “Shift+1” elsewhere. */
function shortcutText(shortcut: Shortcut, mac: boolean): string {
  return capsOf(shortcut, mac).join(mac ? '' : '+')
}

/** The caps in words: a screen reader reads ⇧ and ← as symbol names. */
export function spokenKeys(shortcut: Shortcut, mac: boolean): string {
  if (shortcut.caps) {
    const held = shortcut.caps.flatMap((cap) => MODIFIERS[cap]?.[mac ? 'spokenMac' : 'spoken'] ?? [])
    const keys = shortcut.caps.filter((cap) => !MODIFIERS[cap]).map(spokenCode).join(', ')
    return held.length > 0 ? `${held.join(' ')} with ${keys}` : keys
  }
  return (shortcut.keys[0] ?? '')
    .split('+')
    .map((part) => MODIFIERS[part]?.[mac ? 'spokenMac' : 'spoken'] ?? spokenCode(part))
    .join(' ')
}

function spokenCode(code: string): string {
  return NAMED[code]?.spoken ?? Object.values(NAMED).find((key) => key.cap === code)?.spoken ?? SPOKEN_CAPS[code] ?? keyCap(code)
}

/** shortcutText for the platform the page runs on. */
export function useShortcutText(): (shortcut: Shortcut) => string {
  const mac = useIsMac()
  return (shortcut) => shortcutText(shortcut, mac)
}
