import { useCallback, useState } from 'react'
import type { CommentKind, NewComment, PlacedNode, ScreenTheme } from '@shared/schema'

/** A comment still being written: the point or area is placed, but the server doesn't have it yet. */
export interface Draft {
  flowId: string
  flowTitle: string
  iteration: number
  nodeId: string
  nodeTitle: string
  target: NewComment['target']
  /** Which version of the screen was visible when the comment was started. Set only if the screen has both. */
  theme?: ScreenTheme
  kind: CommentKind
  /** Written in the field at the bottom of the comment panel, not in the form at the pin. */
  inPanel: boolean
}

export const NEW_COMMENT_TEXT = 'new'

export interface DraftControls {
  draft?: Draft
  /** How many times the user tried to leave typed text: the composer asks to save or cancel first. */
  nudges: number
  start: (draft: Omit<Draft, 'kind'>, kind?: CommentKind) => void
  setKind: (kind: CommentKind) => void
  nudge: () => void
  /** Close along with the text. */
  discard: () => void
  /** Close if nothing is typed. */
  dropEmpty: () => void
}

export function useDraft(texts: Map<string, string>): DraftControls {
  const [draft, setDraft] = useState<Draft>()
  const [nudges, setNudges] = useState(0)

  const hasText = useCallback(() => Boolean(texts.get(NEW_COMMENT_TEXT)?.trim()), [texts])
  const nudge = useCallback(() => setNudges((count) => count + 1), [])

  const discard = useCallback(() => {
    texts.delete(NEW_COMMENT_TEXT)
    setDraft(undefined)
    setNudges(0)
  }, [texts])

  const start = useCallback(
    (next: Omit<Draft, 'kind'>, kind?: CommentKind) => {
      if (hasText()) return nudge()
      setDraft((current) => ({ ...next, kind: kind ?? current?.kind ?? 'change' }))
    },
    [hasText, nudge],
  )

  const setKind = useCallback((kind: CommentKind) => setDraft((current) => current && { ...current, kind }), [])
  const dropEmpty = useCallback(() => {
    if (!hasText()) discard()
  }, [hasText, discard])

  return { draft, nudges, start, setKind, nudge, discard, dropEmpty }
}

/** The target of a comment on the whole screen. */
export function nodeTarget(node: PlacedNode): NewComment['target'] {
  return { type: 'node', nodeId: node.id }
}
