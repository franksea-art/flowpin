import { describe, expect, it } from 'vitest'
import { matchesCombo } from '../web/src/lib/match-combo.js'

const press = (key: string, code: string, held: Partial<Record<'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey', boolean>> = {}) => ({
  key,
  code,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...held,
})

describe('key combos', () => {
  it('Mod is ⌘ on a Mac and Ctrl elsewhere, and never the other one', () => {
    const command = press('k', 'KeyK', { metaKey: true })
    const control = press('k', 'KeyK', { ctrlKey: true })
    expect([matchesCombo(command, 'Mod+KeyK', true), matchesCombo(control, 'Mod+KeyK', true)]).toEqual([true, false])
    expect([matchesCombo(command, 'Mod+KeyK', false), matchesCombo(control, 'Mod+KeyK', false)]).toEqual([false, true])
  })

  it('a letter is matched by position, so another layout keeps it', () => {
    // The Cyrillic letter the same key types in the Russian layout.
    expect(matchesCombo(press('\u0441', 'KeyC'), 'KeyC', true)).toBe(true)
    expect(matchesCombo(press('c', 'KeyI'), 'KeyC', true)).toBe(false)
  })

  it('an extra modifier is another combo: ⌘C still copies, ⌘+ still zooms the page', () => {
    expect(matchesCombo(press('c', 'KeyC', { metaKey: true }), 'KeyC', true)).toBe(false)
    expect(matchesCombo(press('C', 'KeyC', { shiftKey: true }), 'KeyC', true)).toBe(false)
    expect(matchesCombo(press('+', 'Equal', { metaKey: true, shiftKey: true }), '+', true)).toBe(false)
    expect(matchesCombo(press('!', 'Digit1', { shiftKey: true }), 'Shift+Digit1', true)).toBe(true)
    expect(matchesCombo(press('1', 'Digit1'), 'Shift+Digit1', true)).toBe(false)
  })

  it('a sign is matched by what is typed, with whatever Shift the layout needs', () => {
    expect(matchesCombo(press('?', 'Slash', { shiftKey: true }), '?', true)).toBe(true)
    expect(matchesCombo(press('?', 'Digit7', { shiftKey: true }), '?', true)).toBe(true)
    expect(matchesCombo(press('+', 'BracketRight'), '+', true)).toBe(true)
    expect(matchesCombo(press('/', 'Slash'), '?', true)).toBe(false)
  })
})
