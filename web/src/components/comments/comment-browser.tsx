import { useEffect, useRef, type ReactNode } from 'react'
import { Scroll } from '@/components/scroll'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import type { CanvasComment } from '@shared/api'
import { Thread } from './thread'

interface CommentBrowserProps {
  /** Threads that can be opened here. */
  comments: readonly CanvasComment[]
  /** While the viewer is open, it shows the thread instead of the panel under it. */
  active?: boolean
  /** Above and below the list, not scrolled. Visible, like the list, until a thread opens. */
  header?: ReactNode
  footer?: ReactNode
  children: ReactNode
}

/** The thread list and the open thread in one place. Focus follows the content both ways. */
export function CommentBrowser({ comments, active = true, header, footer, children }: CommentBrowserProps) {
  const { selectedComment, selectComment } = useCanvasUi()
  const root = useRef<HTMLDivElement>(null)
  const current = active ? comments.find((comment) => comment.id === selectedComment?.id) : undefined
  const currentId = current?.id
  const shownId = useRef<string>(undefined)

  useEffect(() => {
    const before = shownId.current
    shownId.current = currentId
    if (!active || currentId === before) return
    const next = root.current?.querySelector<HTMLElement>(
      currentId ? '[data-thread-title]' : `[data-comment="${before}"]`,
    )
    ;(next ?? root.current)?.focus()
  }, [active, currentId])

  return (
    <div
      ref={root}
      data-comment-browser
      tabIndex={-1}
      // In a short window the list doesn't shrink to nothing: everything scrolls together with the field.
      className="flex min-h-0 flex-1 flex-col overflow-y-auto outline-hidden"
    >
      {current ? (
        <Thread key={current.id} comment={current} onBack={() => selectComment(undefined)} />
      ) : (
        <>
          {header}
          <Scroll className="min-h-24">{children}</Scroll>
          {footer}
        </>
      )}
    </div>
  )
}
