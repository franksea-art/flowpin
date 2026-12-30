import { describe, expect, it } from 'vitest'
import type { Platform } from '../src/shared/schema.js'
import { nativeSize } from '../web/src/lib/screen-size.js'

const size = (width: number, height: number, platform: Platform, device?: string) =>
  nativeSize(
    { file: 'a.png', sha256: 'a'.repeat(64), width, height },
    device ? { adapter: 'web', target: '/', device, theme: 'light', capturedAt: '2026-12-22T10:00:00Z' } : undefined,
    platform,
  )

describe('native screenshot size', () => {
  it('known capture viewport: its width, and half the pixels for a captured element', () => {
    expect(size(780, 1688, 'mobile', '390×844')).toEqual({ width: 390, height: 844 })
    expect(size(2880, 5200, 'web', '1440x900')).toEqual({ width: 1440, height: 2600 })
    expect(size(240, 80, 'web', '390×844')).toEqual({ width: 120, height: 40 })
  })

  it('unknown viewport: from the image width and the app platform', () => {
    expect(size(1179, 2556, 'mobile')).toEqual({ width: 393, height: 852 })
    expect(size(780, 1688, 'mobile').width).toBe(390)
    expect(size(390, 844, 'mobile').width).toBe(390)
    expect(size(2880, 1800, 'web')).toEqual({ width: 1440, height: 900 })
    expect(size(1440, 900, 'web').width).toBe(1440)
    expect(size(780, 1688, 'web').width).toBe(390)
  })
})
