import { useCallback, useState } from 'react'
import { readSetting, saveSetting } from '@/lib/settings'
import type { Iteration, ScreenTheme } from '@shared/schema'

const KEY = 'flowpin-screen-theme'

/** Light or dark screens. If the iteration has no dark versions, there's nothing to pick and no theme. */
export function useScreenTheme(iteration: Iteration | undefined) {
  const [shown, showScreenTheme] = useState<ScreenTheme>(() => (readSetting(KEY) === 'dark' ? 'dark' : 'light'))
  const setScreenTheme = useCallback((theme: ScreenTheme) => {
    showScreenTheme(theme)
    saveSetting(KEY, theme)
  }, [])
  const screenTheme = iteration?.nodes.some((node) => node.assetDark) ? shown : undefined
  return {
    screenTheme,
    /** The user's own pick: the browser remembers it. */
    setScreenTheme,
    /** Show a theme without changing that pick. */
    showScreenTheme,
  }
}
