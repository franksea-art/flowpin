import { ThemeProvider as NextThemesProvider, useTheme } from 'next-themes'
import type { ReactNode } from 'react'
import { useHotkey } from '@/hooks/use-hotkey'
import { SHORTCUTS } from '@/lib/shortcuts'

/** Dark theme by default. The user's choice is kept in the browser; D toggles it. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="dark"
      enableSystem={false}
      disableTransitionOnChange
      storageKey="flowpin-theme"
    >
      <ThemeHotkey />
      {children}
    </NextThemesProvider>
  )
}

function ThemeHotkey() {
  const { resolvedTheme, setTheme } = useTheme()
  useHotkey(SHORTCUTS.theme.keys, () => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark'))
  return null
}
