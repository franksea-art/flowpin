import { Menu } from '@base-ui/react/menu'
import { IconChevronDown } from '@tabler/icons-react'
import type { ReactNode } from 'react'
import { Heading } from '@/components/heading'
import {
  DropdownContent,
  DropdownLabel,
  DropdownMenu,
  DropdownSeparator,
  DropdownTrigger,
} from '@/components/ui/dropdown'
import { MenuItem } from '@/components/ui/menu-item'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import type { Share } from '@/hooks/use-share'
import { isShared } from '@/lib/api'
import { typeClass } from '@/lib/type-scale'
import { cn } from '@/lib/utils'
import type { FlowSummary } from '@shared/api'
import { IterationItems, useIterations } from './iteration-items'
import { SCREEN_THEMES } from './screen-theme-switch'
import { SHARE_PENDING, ShareItems } from './share-menu'

/** On a narrow screen the name, the iteration and whatever didn't fit in the row become one two-line button. */
export function NarrowFlowMenu({ flow, title, share }: { flow: FlowSummary; title: string; share: Share }) {
  const { canvas, screenTheme, setScreenTheme } = useCanvasUi()
  const { numbers, current, shortLabel } = useIterations(flow)
  const choosesIteration = numbers.length > 1
  const shares = !isShared && canvas.iteration !== undefined
  const themesAt = choosesIteration ? numbers.length : 0
  const sharesAt = themesAt + (screenTheme ? SCREEN_THEMES.length : 0)
  const hasMenu = choosesIteration || shares || screenTheme !== undefined

  const lines = (
    <span className="flex min-w-0 flex-col text-left">
      <Heading as="span" variant="compact" className="truncate text-foreground">
        {title}
      </Heading>
      <span className={cn('flex items-center gap-0.5 text-muted-foreground', typeClass('caption'))}>
        <span className="truncate">{share.pending ? SHARE_PENDING : shortLabel}</span>
        {hasMenu && <IconChevronDown aria-hidden size={12} stroke={1.5} className="shrink-0" />}
      </span>
    </span>
  )

  return (
    <>
      <h1 className="sr-only">{title}</h1>
      {hasMenu ? (
        <DropdownMenu>
          <DropdownTrigger
            render={
              <button type="button" className="flex h-9 min-w-0 cursor-pointer items-center rounded-lg px-1 hover:bg-hover">
                {lines}
              </button>
            }
          />
          <DropdownContent checkedIndex={choosesIteration ? current : undefined}>
            {choosesIteration && (
              <Choice label="Iteration" value={current}>
                <IterationItems flow={flow} />
              </Choice>
            )}
            {screenTheme && (
              <>
                {choosesIteration && <DropdownSeparator />}
                <DropdownLabel>Screen theme</DropdownLabel>
                <Choice
                  label="Screen theme"
                  value={themesAt + SCREEN_THEMES.findIndex(({ value }) => value === screenTheme)}
                >
                  {SCREEN_THEMES.map(({ value, label }, index) => (
                    <MenuItem
                      key={value}
                      index={themesAt + index}
                      label={label}
                      checked={value === screenTheme}
                      onSelect={() => setScreenTheme(value)}
                    />
                  ))}
                </Choice>
              </>
            )}
            {shares && (
              <>
                {sharesAt > 0 && <DropdownSeparator />}
                <ShareItems share={share} firstIndex={sharesAt} />
              </>
            )}
          </DropdownContent>
        </DropdownMenu>
      ) : (
        <span className="flex min-w-0 pr-2">{lines}</span>
      )}
    </>
  )
}

/** Each group gets its own radio group: one for the whole menu would allow a single checked item across all of them. */
function Choice({ label, value, children }: { label: string; value: number; children: ReactNode }) {
  return (
    <Menu.RadioGroup aria-label={label} value={value} className="contents">
      {children}
    </Menu.RadioGroup>
  )
}
