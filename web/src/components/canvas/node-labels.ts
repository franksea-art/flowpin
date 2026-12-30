import {
  IconAlertTriangle,
  IconArrowsSplit2,
  IconCircleCheck,
  IconInbox,
  IconLoader2,
  IconNote,
  IconPhoto,
  IconTerminal2,
  IconWorld,
  type Icon,
} from '@tabler/icons-react'
import type { NodeKind, NodeState, PlacedNode, ScreenTheme } from '@shared/schema'
import { onlyThemeLabel, shownVersion } from './screen-version'

export const KIND_LABEL: Record<NodeKind, string> = {
  screen: 'screen',
  decision: 'decision',
  note: 'note',
  external: 'external service',
}

export const NODE_STATE: Record<Exclude<NodeState, 'default'>, { label: string; icon: Icon }> = {
  loading: { label: 'Loading', icon: IconLoader2 },
  empty: { label: 'Empty', icon: IconInbox },
  error: { label: 'Error', icon: IconAlertTriangle },
  success: { label: 'Success', icon: IconCircleCheck },
}

/** The screen was captured with test data. */
export const FIXTURE_LABEL = 'Test data'

/** The person's verdict on a screen. */
export const APPROVED_LABEL = 'Looks good'

const KIND_ICON: Record<NodeKind, Icon> = {
  screen: IconPhoto,
  decision: IconArrowsSplit2,
  note: IconNote,
  external: IconWorld,
}

export function nodeIcon(node: PlacedNode): Icon {
  return node.text === undefined ? KIND_ICON[node.kind] : IconTerminal2
}

export function hasPicture(node: PlacedNode): boolean {
  return node.asset !== undefined || node.text !== undefined
}

/** On the first iteration everything is new, so the mark would say nothing. */
export function changeLabel(node: PlacedNode, iteration: number): string | undefined {
  if (iteration === 1 || node.change === 'same') return undefined
  return node.change === 'new' ? 'New' : 'Changed'
}

/** Title with the card's marks: for screen readers the button's name replaces everything written on it. */
export function spokenTitle(
  node: PlacedNode,
  iteration: number,
  theme: ScreenTheme | undefined,
  approved = false,
): string {
  const marks = [
    approved ? APPROVED_LABEL : undefined,
    changeLabel(node, iteration),
    node.state && node.state !== 'default' ? NODE_STATE[node.state].label : undefined,
    shownVersion(node, theme).capture?.fixture ? FIXTURE_LABEL : undefined,
    onlyThemeLabel(node, theme),
  ]
  return [node.title, ...marks.flatMap((mark) => mark?.toLowerCase() ?? [])].join(', ')
}
