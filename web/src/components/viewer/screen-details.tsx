import type { ReactNode } from 'react'
import { changeLabel, hasPicture, KIND_LABEL, NODE_STATE } from '@/components/canvas/node-labels'
import { shownVersion } from '@/components/canvas/screen-version'
import { formatDate } from '@/components/format'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { isShared } from '@/lib/api'
import { typeClass } from '@/lib/type-scale'
import { cn } from '@/lib/utils'
import type { PlacedNode } from '@shared/schema'

/** Everything known about the screen except the picture itself. */
export function ScreenDetails({ node }: { node: PlacedNode }) {
  const { canvas, screenTheme } = useCanvasUi()
  const { theme, capture } = shownVersion(node, screenTheme)
  const themeName = node.assetDark ? theme : capture?.theme
  const change = changeLabel(node, canvas.iteration?.iteration ?? 1)
  const description = hasPicture(node) && node.description

  const details: [name: string, value: ReactNode][] = [
    ['Kind', node.kind !== 'screen' && KIND_LABEL[node.kind]],
    ['State', node.state && node.state !== 'default' && NODE_STATE[node.state].label],
    ['In this iteration', change?.toLowerCase()],
    ['Route', node.route && <Code>{node.route}</Code>],
    ['Code', node.codeRefs && node.codeRefs.length > 0 && <CodeRefs refs={node.codeRefs} />],
    ['Data', capture?.fixture && 'test data, not real'],
    ['Captured from', capture?.target && <Code>{capture.target}</Code>],
    ['Device', capture?.device],
    ['Theme', themeName],
    ['Language', capture?.locale],
    ['Commit', capture?.commit && <Code>{capture.commit.slice(0, 7)}</Code>],
    ['When', capture?.capturedAt && formatDate(capture.capturedAt)],
    // The capture tool's name means nothing to an outsider.
    ['Captured with', !isShared && capture?.adapter],
  ]
  const known = details.filter(([, value]) => value)

  return (
    <div className={cn('flex flex-col gap-3 px-4 pt-2 pb-4', typeClass('body'))}>
      {description && <p className="whitespace-pre-wrap wrap-break-word">{description}</p>}
      {known.length > 0 && (
        <dl className="flex flex-col gap-2">
          {known.map(([name, value]) => (
            <Detail key={name} name={name}>
              {value}
            </Detail>
          ))}
        </dl>
      )}
      {!description && known.length === 0 && <p className="text-muted-foreground">No details about this screen.</p>}
    </div>
  )
}

function CodeRefs({ refs }: { refs: readonly string[] }) {
  return (
    <ul className="flex flex-col gap-1">
      {refs.map((ref) => (
        <li key={ref}>
          <Code>{ref}</Code>
        </li>
      ))}
    </ul>
  )
}

function Detail({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="flex flex-col">
      <dt className={cn('text-muted-foreground', typeClass('caption'))}>{name}</dt>
      <dd className="min-w-0 wrap-anywhere">{children}</dd>
    </div>
  )
}

function Code({ children }: { children: ReactNode }) {
  return <code className={cn('font-mono', typeClass('caption'))}>{children}</code>
}
