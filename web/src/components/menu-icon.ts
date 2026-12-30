import type { Icon } from '@tabler/icons-react'
import type { IconComponent } from '@/lib/icon-context'
import { libraryIcon } from './library-icon'

const MADE = new Map<Icon, IconComponent>()

/** libraryIcon, made once per glyph: a new component on every render would remount the icon in each row. */
export function menuIcon(glyph: Icon): IconComponent {
  let icon = MADE.get(glyph)
  if (!icon) MADE.set(glyph, (icon = libraryIcon(glyph)))
  return icon
}
