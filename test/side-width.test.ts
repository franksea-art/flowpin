// side-width.ts also writes the width to the page, and the tests' type check has no DOM of its own.
/// <reference lib="dom" />
import { describe, expect, it } from 'vitest'
import {
  canvasSideLimit,
  clampSide,
  nextSideWidth,
  parseSideWidth,
  sideCss,
  viewerSideLimit,
} from '../web/src/lib/side-width.js'

describe('the width of the right column', () => {
  it('stays between 320 and 640', () => {
    expect(clampSide(100, 640)).toBe(320)
    expect(clampSide(400, 640)).toBe(400)
    expect(clampSide(900, 640)).toBe(640)
    expect(clampSide(500, 480)).toBe(480)
  })

  it('a place with less room than the narrowest column still gets 320', () => {
    expect(clampSide(500, 200)).toBe(320)
  })
})

describe('the room for the column', () => {
  it('on the canvas 232 stays between the minimap and the column', () => {
    // 472 is the window taken up by everything else with the flow list open, 216 without it.
    expect(canvasSideLimit(1280, 472)).toBe(576)
    expect(canvasSideLimit(1024, 216)).toBe(576)
    expect(canvasSideLimit(1440, 472)).toBe(640)
    expect(canvasSideLimit(1024, 472)).toBe(320)
  })

  it('on the canvas the limit is in whole pixels and never wider than the room', () => {
    expect(canvasSideLimit(1280.5, 472)).toBe(576)
  })

  it('in the viewer the screenshot keeps half the window', () => {
    expect(viewerSideLimit(600)).toBe(320)
    expect(viewerSideLimit(1000)).toBe(500)
    expect(viewerSideLimit(1001)).toBe(500)
    expect(viewerSideLimit(2000)).toBe(640)
  })
})

describe('the saved width', () => {
  it('is read back in whole pixels', () => {
    expect(parseSideWidth('480')).toBe(480)
    expect(parseSideWidth('400.4')).toBe(400)
  })

  it('is brought into range', () => {
    expect(parseSideWidth('100')).toBe(320)
    expect(parseSideWidth('-500')).toBe(320)
    expect(parseSideWidth('700')).toBe(640)
  })

  it('falls back to the narrowest when there is none or it is broken', () => {
    for (const saved of [undefined, '', 'abc', '480px', 'NaN', 'Infinity', '{"width":480}']) {
      expect(parseSideWidth(saved), String(saved)).toBe(320)
    }
  })
})

describe('resizing with the keyboard', () => {
  it('the left arrow widens and the right arrow narrows by 16', () => {
    expect(nextSideWidth(400, 'ArrowLeft', false, 640)).toBe(416)
    expect(nextSideWidth(400, 'ArrowRight', false, 640)).toBe(384)
  })

  it('with Shift the step is 64', () => {
    expect(nextSideWidth(400, 'ArrowLeft', true, 640)).toBe(464)
    expect(nextSideWidth(400, 'ArrowRight', true, 640)).toBe(336)
  })

  it('a step stops at the narrowest width and at the limit of the place', () => {
    expect(nextSideWidth(320, 'ArrowRight', false, 640)).toBe(320)
    expect(nextSideWidth(490, 'ArrowLeft', false, 500)).toBe(500)
  })

  it('Home goes to the narrowest, End to the limit of the place', () => {
    expect(nextSideWidth(500, 'Home', false, 640)).toBe(320)
    expect(nextSideWidth(400, 'End', false, 500)).toBe(500)
    expect(nextSideWidth(400, 'End', false, 900)).toBe(640)
  })

  it('other keys are left alone', () => {
    for (const key of ['a', 'ArrowUp', 'ArrowDown', 'Enter', 'Escape', 'Tab']) {
      expect(nextSideWidth(400, key, false, 640), key).toBeUndefined()
    }
  })
})

describe('the column in CSS', () => {
  it('follows the variable, 320 until it is set, up to the limit of the place', () => {
    expect(sideCss(500)).toBe('min(var(--side-width, 320px), 500px)')
  })

  it('the cap stays between 320 and 640 whatever the limit', () => {
    expect(sideCss(200)).toBe('min(var(--side-width, 320px), 320px)')
    expect(sideCss(900)).toBe('min(var(--side-width, 320px), 640px)')
  })
})
