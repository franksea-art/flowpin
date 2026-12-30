import { IconMessage, IconSearch } from '@tabler/icons-react'
import { useMemo, useState } from 'react'
import { APPROVED_LABEL, nodeIcon } from '@/components/canvas/node-labels'
import { useApproval } from '@/components/canvas/use-approval'
import { commentNumber, isClosed, newestFirst, placeLabel, rowText, statusView } from '@/components/comments/comment-info'
import { IconButton } from '@/components/icon-button'
import { menuIcon } from '@/components/menu-icon'
import {
  CommandMenu,
  CommandMenuDialog,
  CommandMenuEmpty,
  CommandMenuFooter,
  CommandMenuInput,
  CommandMenuList,
  type CommandMenuItemData,
} from '@/components/ui/command-menu'
import type { TooltipSide } from '@/components/ui/tooltip'
import { useMoveViewer } from '@/components/viewer/viewer-controls'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { useHotkey } from '@/hooks/use-hotkey'
import { SHORTCUTS, useShortcutText } from '@/lib/shortcuts'
import { commentNodeId } from '@shared/pins'
import type { Comment, Iteration } from '@shared/schema'
import { screenOrder } from './screen-tree'

const SCREEN = 'screen:'
const COMMENT = 'comment:'

/** A file shared without comments has no comments to find. */
export function searchLabel(hasComments: boolean): string {
  return hasComments ? SHORTCUTS.search.label : 'Search screens'
}

export function SearchButton({ side }: { side: TooltipSide }) {
  const { setDialog, hasComments } = useCanvasUi()
  const keys = useShortcutText()
  return (
    <IconButton
      label={searchLabel(hasComments)}
      shortcut={keys(SHORTCUTS.search)}
      side={side}
      aria-haspopup="dialog"
      onClick={() => setDialog('search')}
    >
      <IconSearch />
    </IconButton>
  )
}

/** Finds a screen or a comment by any word in it and takes you there, on the canvas or in the viewer. */
export function SearchDialog({ iteration }: { iteration: Iteration }) {
  const ui = useCanvasUi()
  const { canvas, panels, dialog, setDialog, viewerNode, hasComments } = ui
  const moveViewer = useMoveViewer()
  const { approved } = useApproval()
  const open = dialog === 'search'
  const inViewer = viewerNode !== undefined
  const [query, setQuery] = useState('')
  // Each search starts empty: the last one rarely matters, and its results would hide what's new.
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setQuery('')
  }

  useHotkey(
    SHORTCUTS.search.keys,
    (event) => {
      event.preventDefault()
      setDialog(open ? undefined : 'search')
    },
    { anywhere: true },
  )

  const comments = useMemo(
    () => (hasComments ? newestFirst(canvas.everyComment) : []),
    [hasComments, canvas.everyComment],
  )
  const items = useMemo(
    () => [...screenItems(iteration, inViewer, approved), ...commentItems(comments, iteration)],
    [iteration, inViewer, approved, comments],
  )

  const showScreen = (nodeId: string) => {
    if (viewerNode) {
      if (nodeId !== viewerNode.id) moveViewer(nodeId)
      return
    }
    ui.goToScreen(nodeId)
  }

  const showComment = (comment: Comment) => {
    const nodeId = commentNodeId(comment)
    const onScreen = nodeId !== undefined && iteration.nodes.some((node) => node.id === nodeId)
    if (viewerNode) {
      // A comment on the whole flow or on a screen that's gone lives in the comments panel, behind the viewer.
      if (!onScreen) ui.closeViewer()
      else if (nodeId !== undefined && nodeId !== viewerNode.id && !moveViewer(nodeId)) return
    }
    if (!viewerNode || !onScreen) {
      // The panel shows one filter at a time: switch to the one the comment is under.
      ui.setFilter(isClosed(comment) ? 'closed' : 'active')
      panels.set('comments', true)
    }
    ui.selectComment(comment, 'list')
  }

  const pick = (item: CommandMenuItemData) => {
    if (item.value.startsWith(SCREEN)) return showScreen(item.value.slice(SCREEN.length))
    const id = item.value.slice(COMMENT.length)
    const comment = comments.find((entry) => entry.id === id)
    if (comment) showComment(comment)
  }

  return (
    <CommandMenuDialog
      open={open}
      onOpenChange={(next) => setDialog(next ? 'search' : undefined)}
      shortcut={null}
      title={searchLabel(hasComments)}
      description={
        hasComments
          ? 'Type a screen name, an address, a transition or words from a comment.'
          : 'Type a screen name, an address or a transition.'
      }
    >
      <CommandMenu items={items} query={query} onQueryChange={setQuery} onSelect={pick}>
        <CommandMenuInput placeholder={searchLabel(hasComments)} aria-label={searchLabel(hasComments)} />
        <CommandMenuList>
          <CommandMenuEmpty>
            {query.trim() && <p className="wrap-break-word">Nothing found for “{query.trim()}”.</p>}
            <p className="mt-1 text-pretty">
              {hasComments
                ? 'Search by screen name, address, the action that leads to a screen, or words from a comment.'
                : 'Search by screen name, address or the action that leads to a screen.'}
            </p>
          </CommandMenuEmpty>
        </CommandMenuList>
        <CommandMenuFooter />
      </CommandMenu>
    </CommandMenuDialog>
  )
}

function screenItems(iteration: Iteration, inViewer: boolean, approved: ReadonlySet<string>): CommandMenuItemData[] {
  const branchTitle = new Map(iteration.branches.map((branch) => [branch.id, branch.title]))
  return screenOrder(iteration).map((node) => {
    const branch = node.branchId === undefined ? undefined : branchTitle.get(node.branchId)
    // “Tapped Continue” finds the screen that Continue leads to.
    const leadsHere = iteration.edges.flatMap((edge) => (edge.to === node.id && edge.label ? [edge.label] : []))
    // Typing “looks good” lists the marked screens.
    const verdict = approved.has(node.id) ? APPROVED_LABEL : undefined
    const description = [node.route ?? branch, verdict].filter(Boolean).join(' · ')
    return {
      value: `${SCREEN}${node.id}`,
      label: node.title,
      description: description || undefined,
      keywords: [...leadsHere, ...(branch ? [branch] : []), ...(verdict ? [verdict] : [])],
      icon: menuIcon(nodeIcon(node)),
      group: 'Screens',
      action: inViewer ? 'Open in the viewer' : 'Show on the canvas',
    }
  })
}

function commentItems(comments: readonly Comment[], iteration: Iteration): CommandMenuItemData[] {
  return comments.map((comment) => {
    const number = commentNumber(comment)
    return {
      value: `${COMMENT}${comment.id}`,
      label: `#${number} ${rowText(comment)}`,
      description: `${placeLabel(comment, iteration.nodes)} · ${statusView(comment).label}`,
      // The row shows the start of the first message; the search goes through the whole thread.
      keywords: comment.thread.map((message) => message.text),
      icon: menuIcon(IconMessage),
      group: 'Comments',
      action: 'Open comment',
    }
  })
}
