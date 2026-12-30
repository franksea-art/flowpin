/** What a combo is matched against: the part of a KeyboardEvent it needs. */
interface KeyPress {
  key: string
  code: string
  metaKey: boolean
  ctrlKey: boolean
  altKey: boolean
  shiftKey: boolean
}

/** Whether the press is the combo, written as in Shortcut.keys. Modifiers match exactly, so ⌘+ stays the browser's zoom. */
export function matchesCombo(press: KeyPress, combo: string, mac: boolean): boolean {
  // A trailing “+” is the key itself, not a separator: "+" is the plus sign.
  const plus = combo.endsWith('+')
  const parts = (plus ? combo.slice(0, -1) : combo).split('+').filter(Boolean)
  const key = plus ? '+' : (parts.pop() ?? '')
  const has = (modifier: string) => parts.includes(modifier)
  if (press.metaKey !== (has('Meta') || (mac && has('Mod')))) return false
  if (press.ctrlKey !== (has('Ctrl') || (!mac && has('Mod')))) return false
  if (press.altKey !== has('Alt')) return false
  // A character comes with whatever Shift its layout needs: “?” is Shift+/ in English and Shift+7 in Russian.
  if (key.length === 1) return press.key === key
  // Match the key's position, not its letter: other layouts, such as Russian, put a different letter there.
  return press.shiftKey === has('Shift') && press.code === key
}
