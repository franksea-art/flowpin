import { IconMoon, IconSun } from '@tabler/icons-react'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import type { PlacedNode } from '@shared/schema'
import { Mark } from './mark'
import { onlyTheme, onlyThemeLabel } from './screen-version'

/** "Light only": dark screens are selected, but this one was captured in a single theme. */
export function ThemeMark({ node, className }: { node: PlacedNode; className?: string }) {
  const { screenTheme } = useCanvasUi()
  const label = onlyThemeLabel(node, screenTheme)
  if (!label) return null
  const Glyph = onlyTheme(node, screenTheme) === 'dark' ? IconMoon : IconSun
  return <Mark lead={<Glyph aria-hidden size={12} stroke={1.5} />} label={label} className={className} />
}
