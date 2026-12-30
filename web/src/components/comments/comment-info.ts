import {
  IconBan,
  IconCheck,
  IconChecks,
  IconGitBranch,
  IconMessageCircle,
  IconMessageQuestion,
  IconPencil,
  IconProgress,
  IconQuestionMark,
  IconRobot,
  IconSend,
  type Icon,
} from '@tabler/icons-react'
import { isShared } from '@/lib/api'
import type { CanvasComment } from '@shared/api'
import { commentNodeId, hasUnsent, isHeld } from '@shared/pins'
import type { Comment, CommentKind, CommentStatus, PlacedNode } from '@shared/schema'

interface StatusView {
  label: string
  /** Pin background and the number on it. The icon and label repeat the color: color alone can't tell statuses apart. */
  color: string
  /** An area's frame: the pin's fill with the number's color around it, so one of the two shows on any screenshot. */
  line: string
  icon: Icon
}

// Whoever gets the file never sent anything and doesn't know about the agent: they care whether the change is done.
const STATUS: Record<CommentStatus, StatusView> = {
  draft: {
    label: 'Draft',
    color: 'bg-status-draft text-status-draft-foreground',
    line: 'border-status-draft outline-status-draft-foreground',
    icon: IconPencil,
  },
  open: {
    label: isShared ? 'Open' : 'Sent',
    color: 'bg-status-open text-status-open-foreground',
    line: 'border-status-open outline-status-open-foreground',
    icon: isShared ? IconMessageCircle : IconSend,
  },
  acknowledged: {
    label: isShared ? 'In progress' : 'With the agent',
    color: 'bg-status-acknowledged text-status-acknowledged-foreground',
    line: 'border-status-acknowledged outline-status-acknowledged-foreground',
    icon: isShared ? IconProgress : IconRobot,
  },
  addressed: {
    label: 'Fixed',
    color: 'bg-status-addressed text-status-addressed-foreground',
    line: 'border-status-addressed outline-status-addressed-foreground',
    icon: IconCheck,
  },
  wontfix: {
    label: 'Won’t fix',
    color: 'bg-status-wontfix text-status-wontfix-foreground',
    line: 'border-status-wontfix outline-status-wontfix-foreground',
    icon: IconBan,
  },
  resolved: {
    label: 'Resolved',
    color: 'bg-status-resolved text-status-resolved-foreground',
    line: 'border-status-resolved outline-status-resolved-foreground',
    icon: IconChecks,
  },
}

/** The frame of an area that is still being drawn or written. */
export const DRAFT_LINE = STATUS.draft.line

export const KIND_OPTIONS: { value: CommentKind; label: string; icon: Icon }[] = [
  { value: 'change', label: 'Change', icon: IconPencil },
  { value: 'question', label: 'Question', icon: IconQuestionMark },
]

/** The field's placeholder follows the picked type. on: the whole screen, or a spot: where a pin stands, a question of the flow. */
export function kindPrompt(kind: CommentKind, on: 'screen' | 'spot'): string {
  if (kind === 'question') return 'What do you want to ask the agent?'
  return on === 'screen' ? 'What should change on this screen?' : 'What should change here?'
}

export function kindLabel(kind: CommentKind): string {
  return kind === 'question' ? 'Question' : 'Change'
}

export function statusView(comment: CanvasComment): StatusView {
  // Colored like a draft: the agent doesn't have it yet either.
  if (isHeld(comment)) return { ...STATUS.draft, label: 'From the repository', icon: IconGitBranch }
  if (comment.status !== 'draft' && hasUnsent(comment)) {
    return { ...STATUS.draft, label: 'Reply not sent', icon: IconMessageCircle }
  }
  const view = STATUS[comment.status]
  if (!isShared && agentAsks(comment)) return { ...view, label: 'Agent has a question', icon: IconMessageQuestion }
  return comment.status === 'addressed' && comment.kind === 'question' ? { ...view, label: 'Answered' } : view
}

export function commentNumber(comment: Comment): number {
  return Number(comment.id.slice(2))
}

export function firstText(comment: Comment): string {
  return comment.thread[0]?.text ?? ''
}

/** The start of the comment for the pin label: the full text is read in the thread. */
export function shortText(comment: Comment): string {
  return clip(firstText(comment))
}

/** A list row: the agent's question is yours to answer, so it matters more than your first text. */
export function rowText(comment: Comment): string {
  return !isShared && agentAsks(comment) ? clip(comment.thread.at(-1)?.text ?? '') : shortText(comment)
}

function clip(value: string): string {
  const text = value.replace(/\s+/g, ' ')
  return text.length > 100 ? `${text.slice(0, 100).trimEnd()}…` : text
}

/** A part of the image in %, from its top left corner. A point is a region of no size. */
export interface Region {
  x: number
  y: number
  w: number
  h: number
}

/** Where on the image a comment points. None means the whole screen, or no screen at all. */
export function regionOf(target: Comment['target']): Region | undefined {
  if (target.type === 'point') return { x: target.x, y: target.y, w: 0, h: 0 }
  if (target.type === 'area') return { x: target.x, y: target.y, w: target.w, h: target.h }
  return undefined
}

export function isArea(region: Region): boolean {
  return region.w > 0 && region.h > 0
}

export function placeLabel(comment: Comment, nodes: readonly PlacedNode[]): string {
  const nodeId = commentNodeId(comment)
  if (nodeId === undefined) return comment.target.type === 'edge' ? 'Transition' : 'Whole flow'
  return nodes.find((node) => node.id === nodeId)?.title ?? comment.context.nodeTitle ?? nodeId
}

export function isClosed(comment: Comment): boolean {
  return comment.status === 'resolved'
}

/** The agent asks by replying in the thread without changing the status: if it has the last word, it asked. */
function agentAsks(comment: Comment): boolean {
  return (comment.status === 'open' || comment.status === 'acknowledged') && comment.thread.at(-1)?.author === 'agent'
}

/** Whose turn it is. An unsent reply is yours too: it still has to be sent. */
export type Turn = 'you' | 'agent' | 'draft' | 'closed'

export function turnOf(comment: CanvasComment): Turn {
  if (isClosed(comment)) return 'closed'
  if (comment.status === 'draft') return 'draft'
  if (comment.status === 'addressed' || comment.status === 'wontfix') return 'you'
  return agentAsks(comment) || hasUnsent(comment) ? 'you' : 'agent'
}

export function newestFirst<T extends Comment>(comments: readonly T[]): T[] {
  return [...comments].sort((a, b) => commentNumber(b) - commentNumber(a))
}
