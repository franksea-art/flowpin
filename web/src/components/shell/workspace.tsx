import { useEffect } from 'react'
import { CanvasHotkeys } from '@/components/canvas/canvas-hotkeys'
import { CanvasToolbar, CommentModeHint, ThemeButton, ZoomPlaque } from '@/components/canvas/canvas-toolbar'
import { CanvasView } from '@/components/canvas/canvas-view'
import { CommentPanel } from '@/components/comments/comment-panel'
import { PlayLauncher } from '@/components/play/play-launcher'
import { PlayView } from '@/components/play/play-view'
import { Plaque } from '@/components/plaque'
import { ScreenViewer } from '@/components/viewer/screen-viewer'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { useCommentHotkeys } from '@/hooks/use-comment-hotkeys'
import { AppHeader } from './app-header'
import { AppStatus } from './app-status'
import { FlowList } from './flow-list'
import { Notices } from './notices'
import { SearchDialog } from './search-dialog'
import { ShortcutsDialog } from './shortcuts-dialog'
import { SidePanel } from './side-panel'

export function Workspace() {
  const { canvas, panels, fresh, seeFresh, play } = useCanvasUi()
  const { iteration, state, flow } = canvas
  const { covered, map } = panels
  const unseen = fresh?.unseen ?? false
  useCommentHotkeys()

  useEffect(() => {
    // An iteration arrived while you were in another tab: the mark stays in the tab title until you come back.
    document.title = `${unseen ? '● ' : ''}${flow ? `${flow.title} — Flowpin` : 'Flowpin'}`
  }, [flow, unseen])

  useEffect(() => {
    if (!unseen) return
    const back = () => {
      if (!document.hidden) seeFresh()
    }
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  }, [unseen, seeFresh])

  return (
    <div className="relative isolate h-full overflow-hidden bg-canvas">
      <AppHeader />
      {iteration && <Notices />}
      {/* While the iteration loads, the flow list is already there but the tools aren't yet. */}
      <SidePanel name="flows" open={panels.flows && state !== undefined && state.flows.length > 0}>
        <FlowList />
      </SidePanel>
      {iteration ? (
        <>
          <CanvasToolbar iteration={iteration} />
          <main className="absolute inset-0 overflow-hidden">
            <CanvasView key={iteration.flowId} iteration={iteration} />
          </main>
          <CommentModeHint
            covered={{
              left: map ? map.left + map.width : covered.left,
              right: panels.coveredRight,
              bottom: covered.bottom,
            }}
            whole="To comment on a whole screen, click its title."
          />
          <PlayLauncher iteration={iteration} />
        </>
      ) : (
        <>
          <main className="absolute inset-0 overflow-auto">
            <AppStatus />
          </main>
          <Plaque className="absolute right-3 bottom-3 z-10 p-1">
            <ThemeButton side="left" />
          </Plaque>
        </>
      )}
      <SidePanel name="comments" open={panels.comments && iteration !== undefined}>
        <CommentPanel />
      </SidePanel>
      {iteration && <ZoomPlaque />}
      <PlayView />
      <ScreenViewer />
      {iteration && (
        <>
          <CanvasHotkeys iteration={iteration} />
          {/* Search isn’t mounted in Play: a found screen would open behind it. */}
          {!play && <SearchDialog iteration={iteration} />}
        </>
      )}
      <ShortcutsDialog />
    </div>
  )
}
