import type { Asset, CaptureMeta, PlacedNode, ScreenTheme } from '@shared/schema'

interface ScreenVersion {
  theme: ScreenTheme
  asset?: Asset
  capture?: CaptureMeta
}

export const VERSION_LABEL: Record<ScreenTheme, string> = { light: 'Light version', dark: 'Dark version' }

/** The screen version the person sees. Dark is selected but the screen has none: light. */
export function shownVersion(node: PlacedNode, theme: ScreenTheme | undefined): ScreenVersion {
  return theme === 'dark' && node.assetDark
    ? { theme, asset: node.assetDark, capture: node.captureDark }
    : { theme: 'light', asset: node.asset, capture: node.capture }
}

/** The theme of the visible screenshot. A single screenshot can be dark too: the capture data tells. */
export function seenTheme(node: PlacedNode, theme: ScreenTheme | undefined): ScreenTheme {
  if (node.assetDark) return shownVersion(node, theme).theme
  return node.capture?.theme === 'dark' ? 'dark' : 'light'
}

/** The screen was captured in one theme and the other is selected. */
export function onlyTheme(node: PlacedNode, theme: ScreenTheme | undefined): ScreenTheme | undefined {
  if (!theme || !node.asset || node.assetDark) return undefined
  const own = seenTheme(node, theme)
  return own === theme ? undefined : own
}

export function onlyThemeLabel(node: PlacedNode, theme: ScreenTheme | undefined): string | undefined {
  const own = onlyTheme(node, theme)
  return own && (own === 'dark' ? 'Dark only' : 'Light only')
}
