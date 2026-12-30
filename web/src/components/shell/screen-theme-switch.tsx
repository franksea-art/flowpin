import { IconContrast2 } from '@tabler/icons-react'
import { useId } from 'react'
import { IconButton } from '@/components/icon-button'
import { Segmented } from '@/components/segmented'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { typeClass } from '@/lib/type-scale'
import { cn } from '@/lib/utils'
import type { ScreenTheme } from '@shared/schema'

export const SCREEN_THEMES: readonly { value: ScreenTheme; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
]

/** Which screens to show. Unrelated to the canvas theme, which has its own button and the D key. */
export function ScreenThemeSwitch() {
  const { screenTheme, setScreenTheme } = useCanvasUi()
  if (!screenTheme) return null
  return (
    <div className="flex shrink-0 items-center gap-2 lg:pl-1">
      {/* Screen readers get the same from the group name. */}
      <span aria-hidden className={cn('text-muted-foreground max-lg:hidden', typeClass('body', 'compact'))}>
        Screens
      </span>
      <Segmented label="Screen theme" value={screenTheme} options={SCREEN_THEMES} onChange={setScreenTheme} />
    </div>
  )
}

/** The same as a single button: in a narrower window's top row the group would take room from the flow name. */
export function ScreenThemeButton() {
  const { screenTheme, setScreenTheme } = useCanvasUi()
  const nameId = useId()
  if (!screenTheme) return null
  const dark = screenTheme === 'dark'
  return (
    <>
      {/* The tooltip changes with the state, so "pressed" next to it would read backwards to a screen reader. */}
      <span id={nameId} hidden>
        Dark screens
      </span>
      <IconButton
        label={dark ? 'Show light screens' : 'Show dark screens'}
        active={dark}
        aria-pressed={dark}
        aria-labelledby={nameId}
        onClick={() => setScreenTheme(dark ? 'light' : 'dark')}
      >
        <IconContrast2 />
      </IconButton>
    </>
  )
}
