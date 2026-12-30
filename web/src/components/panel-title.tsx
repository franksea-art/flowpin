import type { ReactNode } from 'react'
import { Heading } from './heading'

/** Side panel header: the title and the "Hide" button. */
export function PanelTitle({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <header className="flex shrink-0 items-center justify-between gap-2 py-1 pr-1 pl-4">
      <Heading title={hint} className="min-w-0 truncate">
        {title}
      </Heading>
      {children}
    </header>
  )
}
