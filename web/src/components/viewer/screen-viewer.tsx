import { Dialog } from '@base-ui/react/dialog'
import { IconX } from '@tabler/icons-react'
import { motion } from 'motion/react'
import { useLayoutEffect, useRef, useState } from 'react'
import { ApprovalStatus, ApprovedMark } from '@/components/canvas/approved-mark'
import { ModeSwitch } from '@/components/canvas/canvas-toolbar'
import { hasPicture } from '@/components/canvas/node-labels'
import { ScreenContextMenu, ScreenMenuArea, ScreenMenuButton } from '@/components/canvas/screen-menu'
import { ScreenSurface } from '@/components/canvas/screen-surface'
import { shownVersion } from '@/components/canvas/screen-version'
import { ThemeMark } from '@/components/canvas/theme-mark'
import { useApproval } from '@/components/canvas/use-approval'
import { CommentBrowser } from '@/components/comments/comment-browser'
import { isClosed } from '@/components/comments/comment-info'
import { CommentList } from '@/components/comments/comment-list'
import { NewCommentField } from '@/components/comments/new-comment-field'
import { NodePins } from '@/components/comments/pin-layer'
import { Heading } from '@/components/heading'
import { IconButton } from '@/components/icon-button'
import { Plaque } from '@/components/plaque'
import { Scroll } from '@/components/scroll'
import { DoneNote } from '@/components/shell/done-note'
import { ViewerNotices } from '@/components/shell/notices'
import { ReviewProgress, useReviewCount } from '@/components/shell/review-progress'
import { ScreenThemeSwitch } from '@/components/shell/screen-theme-switch'
import { SendControls } from '@/components/shell/send-controls'
import { Tabs, TabsItem, TabsPanel } from '@/components/ui/tabs'
import { ViewerColumn } from '@/components/viewer-column'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { moveFocusToTitle } from '@/hooks/use-comment-hotkeys'
import { NEW_COMMENT_TEXT } from '@/hooks/use-draft'
import { useDense } from '@/hooks/use-media-query'
import { usePopupExit } from '@/hooks/use-popup-exit'
import { isShared } from '@/lib/api'
import { isTall, nativeSize, shownSize, type ViewSize } from '@/lib/screen-size'
import { spring } from '@/lib/springs'
import { typeClass } from '@/lib/type-scale'
import { cn } from '@/lib/utils'
import { commentNodeId } from '@shared/pins'
import type { PlacedNode } from '@shared/schema'
import {
  BeforePicture,
  CAPTION_HEIGHT,
  comparedSize,
  Figure,
  SIDE_GAP,
  SIDE_MIN,
  Swipe,
  useBefore,
  type CompareView,
} from './compare'
import { ApproveButton } from './approve-button'
import { NoPicture } from './no-picture'
import { ScreenDetails } from './screen-details'
import { useContentSize } from './use-content-size'
import { useViewerSteps, ViewerControls } from './viewer-controls'

const TABS_ID = 'viewer-side'

/** One screen filling the window: the screenshot, with its comments and everything known about it alongside. */
export function ScreenViewer() {
  const {
    viewerNode,
    viewerView,
    setViewerView,
    closeViewer,
    viewerOpener,
    commentMode,
    setCommentMode,
    draftPlace,
    dialog,
  } = useCanvasUi()
  const open = viewerNode !== undefined
  const popup = useRef<HTMLDivElement>(null)
  // While the viewer fades out, the screen is already gone, but something still has to be shown.
  const [shown, setShown] = useState(viewerNode)
  if (viewerNode && viewerNode !== shown) setShown(viewerNode)
  // The size the person picked holds while they page through screens and is forgotten on close.
  const [size, setSize] = useState<ViewSize>()
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setSize(undefined)
  }

  const onOpenChange = (_: boolean, details: Dialog.Root.ChangeEventDetails) => {
    if (details.reason === 'escape-key') {
      // Both the pin form and the viewer hear Esc: the viewer yields to the form, whichever comes first.
      const { target } = details.event
      if (draftPlace === 'viewer' || (target instanceof Element && target.closest('[data-composer]'))) {
        return details.cancel()
      }
      if (commentMode) {
        details.cancel()
        moveFocusToTitle()
        return setCommentMode(false)
      }
    }
    closeViewer()
  }
  const { actionsRef, rootOpen, change, finish } = usePopupExit(open, onOpenChange, spring.moderate)

  return (
    <Dialog.Root open={rootOpen} onOpenChange={change} actionsRef={actionsRef}>
      <Dialog.Portal>
        <Dialog.Popup
          ref={popup}
          data-viewer
          // Search and the list of keys sit over the viewer, but their backdrop is under it: a click beside them must
          // reach the backdrop and close them, and Esc must stay with them. The dialog is cleared before the window
          // fades out, so the viewer takes the returning focus again.
          inert={dialog !== undefined}
          initialFocus={popup}
          finalFocus={() => viewerOpener.current ?? true}
          className={cn(
            'fixed inset-0 z-(--z-modal) flex flex-col overflow-y-auto bg-canvas text-foreground outline-none sm:flex-row sm:overflow-hidden',
            !open && 'pointer-events-none',
          )}
          render={
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: open ? 1 : 0 }}
              transition={open ? spring.moderate : spring.moderate.exit}
              onAnimationComplete={() => {
                if (!open) finish()
              }}
            />
          }
        >
          {shown && (
            <>
              <Stage node={shown} size={size} onSize={setSize} view={viewerView} onView={setViewerView} />
              {/* Notices sit above the comments, not on the screenshot. In a narrow window they go between the two. */}
              <ViewerColumn className="sm:gap-2">
                <ViewerNotices />
                <Side key={shown.id} node={shown} />
              </ViewerColumn>
            </>
          )}
          <ApprovalStatus place="viewer" />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

interface StageProps {
  node: PlacedNode
  size?: ViewSize
  onSize: (size: ViewSize) => void
  view: CompareView
  onView: (view: CompareView) => void
}

function Stage({ node, size, onSize, view, onView }: StageProps) {
  const { canvas, closeViewer, screenTheme, commentMode, setCommentMode, draft, draftPlace, texts, sendResult } =
    useCanvasUi()
  const dense = useDense()
  const scroller = useRef<HTMLDivElement>(null)
  const room = useContentSize(scroller)
  const [controlsBox, setControlsBox] = useState<HTMLDivElement | null>(null)
  const controlsHeight = useHeight(controlsBox)
  const steps = useViewerSteps(node)
  const before = useBefore(node)
  const picture = hasPicture(node)
  const approval = useApproval()
  const reviewed = useReviewCount().done
  const approvable = approval.canApprove(node)
  const review = approvable || reviewed > 0
  const themes = node.assetDark !== undefined
  const modes = canvas.canComment && picture
  // While the send result is pending, the button doesn't vanish from under focus.
  const send = !isShared && (canvas.unsentCount > 0 || sendResult !== undefined)
  // On a narrow screen the theme switch and the mode panel stack under each other, below the title row.
  const tallTop = themes && (modes || send)
  const number = canvas.iteration?.iteration ?? 1

  const { asset, capture } = shownVersion(node, screenTheme)
  const native = asset && canvas.iteration ? nativeSize(asset, capture, canvas.iteration.platform) : undefined

  const sideFits = room !== undefined && room.width >= 2 * SIDE_MIN + SIDE_GAP
  const views: CompareView[] = sideFits ? ['after', 'side', 'swipe'] : ['after', 'swipe']
  // "Side by side" can't be read in a narrow window, so it becomes "Slider". Pins live only on the current screenshot:
  // while commenting, show "After".
  const wanted = view === 'side' && !sideFits ? 'swipe' : view
  const shownView = before && native && !(commentMode && wanted === 'swipe') ? wanted : 'after'
  const chooseView = (next: CompareView) => {
    // "Slider" has no pins: a form with typed text would vanish while the viewer kept waiting for it.
    if (next === 'swipe' && draftPlace === 'viewer') {
      if (texts.get(NEW_COMMENT_TEXT)?.trim()) return draft.nudge()
      draft.dropEmpty()
    }
    if (next === 'swipe' && commentMode) setCommentMode(false)
    onView(next)
  }

  // Compared at one scale, top to top: both screenshots together fit the room as if they were one.
  const earlier = before?.status === 'ready' ? before.native : native
  const whole = native && earlier ? comparedSize(shownView, native, earlier) : undefined
  const wholeRoom =
    room && shownView !== 'after'
      ? { width: room.width - (shownView === 'side' ? SIDE_GAP : 0), height: room.height - CAPTION_HEIGHT }
      : room
  const shown =
    native && whole && wholeRoom ? shownSize(whole, wholeRoom, size, isTall(native, capture)) : undefined
  const scale = shown && whole ? shown.width / whole.width : 1
  const choosable = shown !== undefined && shown.options.length > 1

  const controls = steps.total > 1 || choosable || before !== undefined || review || (picture && commentMode)
  // The comment mode hint and the bottom of the screenshot stay clear of the bottom panel. In two rows it is taller.
  const controlsSpace = controls ? 12 + (controlsHeight ?? (dense ? 36 : 44)) : 0
  const regionLabel = !picture
    ? 'Description'
    : before && shownView !== 'after'
      ? `Comparison with iteration ${before.number}`
      : 'Screenshot'

  // Another screen opens at the top, not where the previous one was scrolled to.
  useLayoutEffect(() => {
    scroller.current?.scrollTo(0, 0)
  }, [node.id])

  return (
    <div className="relative min-h-72 min-w-0 flex-1">
      <ScreenContextMenu>
        <ScreenMenuArea
          nodeId={node.id}
          disabled={!picture}
          className="contents"
          // The earlier iteration and the slider aren't this screen's picture: there the browser keeps its menu.
          filter={(target) => target === scroller.current || target.closest('[data-screen-picture]') !== null}
        >
          <div
            ref={scroller}
            role="region"
            aria-label={regionLabel}
            data-viewer-scroll
            // A long screenshot scrolls from the keyboard too.
            tabIndex={0}
            style={{ paddingBottom: controls ? controlsSpace + 8 : undefined }}
            className={cn(
              'absolute inset-0 flex overflow-auto overscroll-contain p-4 focus-inset',
              tallTop ? 'pt-28 lg:pt-16' : 'pt-16',
            )}
          >
            {!picture ? (
              <NoPicture node={node} />
            ) : before && native && asset && earlier && whole && shownView === 'side' ? (
              <div className={cn('m-auto flex shrink-0 items-start gap-4', !shown && 'invisible')}>
                <Figure caption={before.label} width={earlier.width * scale}>
                  <BeforePicture before={before} placeholder={native} />
                </Figure>
                <Figure caption={`Iteration ${number}`} width={native.width * scale}>
                  <div className="rounded-md canvas-hairline">
                    <ScreenSurface key={node.id} node={node} place="viewer" />
                  </div>
                </Figure>
              </div>
            ) : before && native && asset && earlier && whole && shownView === 'swipe' ? (
              <div className={cn('m-auto flex shrink-0', !shown && 'invisible')}>
                <Swipe
                  before={before}
                  after={{ asset, number, alt: `Screenshot: ${node.title}, iteration ${number}` }}
                  beforeWidth={earlier.width * scale}
                  afterWidth={native.width * scale}
                  height={whole.height * scale}
                />
              </div>
            ) : (
              <div
                className={cn('m-auto shrink-0 rounded-md canvas-hairline', native && !shown && 'invisible')}
                // Terminal text takes the card's width: its lines don't wrap.
                style={{ width: native ? (shown?.width ?? native.width) : node.width }}
              >
                <ScreenSurface key={node.id} node={node} place="viewer" />
              </div>
            )}
          </div>
        </ScreenMenuArea>
      </ScreenContextMenu>

      <div className="pointer-events-none absolute inset-x-3 top-3 flex items-start justify-between gap-2">
        <Plaque className="pointer-events-auto flex min-w-0 items-center gap-1 p-1">
          <IconButton label="Close viewer" onClick={closeViewer}>
            <IconX />
          </IconButton>
          <Dialog.Title
            data-card-header
            tabIndex={-1}
            title={node.title}
            render={<Heading className="min-w-12 truncate pr-2" />}
          >
            {node.title}
          </Dialog.Title>
          {/* Where the mark can't be changed there is no button showing it, so it sits by the title as on the card. */}
          {!approvable && approval.approved.has(node.id) && (
            <ApprovedMark className={cn('pr-2 text-muted-foreground', typeClass('caption'))} />
          )}
          <ThemeMark node={node} className={cn('pr-2 text-muted-foreground', typeClass('caption'))} />
          <span className={cn('max-sm:sr-only shrink-0 pr-2 whitespace-nowrap text-muted-foreground', typeClass('caption'))}>
            Iteration {number}
          </span>
          <NodePins
            node={node}
            place="viewer"
            className="-my-2 max-w-1/2 shrink-0 overflow-x-auto py-2 pr-3 pl-1 scrollbar-hide"
          />
          {picture && <ScreenMenuButton node={node} />}
        </Plaque>
        {(themes || modes || send) && (
          // On a narrow screen two panels in a row would leave no room for the title.
          <div className="flex shrink-0 flex-col items-end gap-2 lg:flex-row lg:items-stretch">
            {themes && (
              <Plaque className="pointer-events-auto flex items-center p-1">
                <ScreenThemeSwitch />
              </Plaque>
            )}
            {(modes || send) && (
              <Plaque className="pointer-events-auto flex items-center gap-1 p-1">
                {modes && <ModeSwitch side="bottom" />}
                {send && canvas.flow && <SendControls key={canvas.flow.flowId} />}
              </Plaque>
            )}
          </div>
        )}
      </div>
      {/* Under the top row, where the screenshot starts: the bar along the bottom keeps its buttons in sight. */}
      <DoneNote place="viewer" className={cn('absolute inset-x-3', tallTop ? 'top-28 lg:top-16' : 'top-16')} />
      <ViewerControls
        hint={picture ? 'To comment on the whole screen, use the field below the comments.' : undefined}
        ref={setControlsBox}
        steps={steps}
        review={
          review && (
            <>
              {approvable && <ApproveButton node={node} />}
              <ReviewProgress place="viewer" sign={!approvable} />
            </>
          )
        }
        size={choosable ? { mode: shown.mode, options: shown.options, choose: onSize } : undefined}
        compare={before ? { view: shownView, views, before: before.number, choose: chooseView } : undefined}
      />
    </div>
  )
}

function Side({ node }: { node: PlacedNode }) {
  const { canvas, hasComments, selectedComment } = useCanvasUi()
  const [tab, setTab] = useState(0)
  const here = canvas.comments.filter((comment) => commentNodeId(comment) === node.id)
  const active = here.filter((comment) => !isClosed(comment))
  const closed = here.filter(isClosed)

  // A pin opens a thread whatever tab is active. Back from the thread leads to the list.
  const threadOpen = here.some((comment) => comment.id === selectedComment?.id)
  if (threadOpen && tab !== 0) setTab(0)
  // With no comments, in a narrow window the panel shrinks to the tabs and the field and gives the rest to the screenshot.
  const short = hasComments && here.length === 0 && tab === 0

  return (
    <Plaque
      className={cn(
        'mx-3 mb-3 flex shrink-0 flex-col overflow-hidden sm:m-0 sm:min-h-0 sm:flex-1',
        !short && 'h-2/5 min-h-72 sm:h-auto',
      )}
    >
      {hasComments ? (
        <CommentBrowser
          comments={here}
          header={
            <Tabs
              aria-label="Comments and screen details"
              idPrefix={TABS_ID}
              selectedIndex={tab}
              onSelect={setTab}
              className="m-2 shrink-0"
            >
              <TabsItem index={0} label={here.length > 0 ? `Comments (${here.length})` : 'Comments'} />
              <TabsItem index={1} label="About the screen" />
            </Tabs>
          }
          footer={<NewCommentField node={node} />}
        >
          <TabsPanel index={0} selectedIndex={tab} idPrefix={TABS_ID}>
            {active.length > 0 && <CommentList comments={active} label="Open comments" showPlace={false} />}
            {closed.length > 0 && (
              <section aria-labelledby="viewer-closed" className={cn(active.length > 0 && 'mt-2')}>
                <h3 id="viewer-closed" className={cn('px-4 py-1 text-muted-foreground', typeClass('caption'))}>
                  Resolved
                </h3>
                <CommentList comments={closed} label="Resolved comments" showPlace={false} />
              </section>
            )}
            {here.length === 0 && (
              <p className={cn('px-4 py-2 text-muted-foreground', typeClass('body'))}>
                {isShared ? 'No comments on this screen.' : 'No comments on this screen yet.'}
              </p>
            )}
          </TabsPanel>
          <TabsPanel index={1} selectedIndex={tab} idPrefix={TABS_ID}>
            <ScreenDetails node={node} />
          </TabsPanel>
        </CommentBrowser>
      ) : (
        <>
          <Heading as="h3" className="shrink-0 px-4 pt-3 pb-1">
            About the screen
          </Heading>
          <Scroll>
            <ScreenDetails node={node} />
          </Scroll>
        </>
      )}
    </Plaque>
  )
}

/** Height of the bottom panel: in a narrow window it wraps into two rows. */
function useHeight(element: HTMLElement | null): number | undefined {
  const [height, setHeight] = useState<number>()
  useLayoutEffect(() => {
    if (!element) return setHeight(undefined)
    const measure = () => setHeight(element.offsetHeight)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [element])
  return height
}
