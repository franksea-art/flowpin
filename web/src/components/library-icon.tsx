import type { Icon } from '@tabler/icons-react'
import type { IconComponent } from '@/lib/icon-context'

/** A Tabler icon for library components: they pass line width as strokeWidth, Tabler expects stroke. */
export function libraryIcon(Glyph: Icon): IconComponent {
  return function LibraryIcon({ size, strokeWidth, className }) {
    return <Glyph aria-hidden size={size} stroke={strokeWidth} className={className} />
  }
}
