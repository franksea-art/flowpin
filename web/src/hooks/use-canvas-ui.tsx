import type { Rect } from '@xyflow/react'
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react'
import { cardHeaderOf } from '@/components/canvas/find-card'
import { pictureRect } from '@/components/canvas/picture-box'
import { shownVersion } from '@/components/canvas/screen-version'
import { firstText, isClosed, regionOf, type Region } from '@/components/comments/comment-info'
import { editKey } from '@/components/comments/kept-keys'
import { currentStep, startPass, walked, type PlayPass, type Walked } from '@/components/play/play-path'
import type { CompareView } from '@/components/viewer/compare'
import { isShared } from '@/lib/api'
import { useCanvas, type Canvas } from '@/lib/use-canvas'
import { commentNodeId } from '@shared/pins'
import type { Comment, CommentKind, NewComment, PlacedNode, ScreenTheme } from '@shared/schema'
import { useDraft, type DraftControls } from './use-draft'
import { usePanels, type Panels } from './use-panels'
import { useScreenTheme } from './use-screen-theme'
import { useViewportControls, type ViewportControls } from './use-viewport-controls'

export type CommentFilter = 'active' | 'closed'
type ViewerScope = 'all' | 'changed'
type CanvasDialog = 'search' | 'shortcuts'

/** How much canvas to show around a point: on a tall screenshot the whole screen would make the pin unreadable. */
const AROUND_POINT = { width: 720, height: 560 }
/** An area shows whole, with a quarter of its size free on each side. */
const AROUND_AREA = 1.5

export interface CanvasUi {
  canvas: Canvas
  panels: Panels
  viewport: ViewportControls

  /** Which screens are picked. Unset means the flow has one version of its screens and no switch. */
  screenTheme?: ScreenTheme
  setScreenTheme: (theme: ScreenTheme) => void

  /** There's room for comments. A file shared without them shows nothing about comments. */
  hasComments: boolean
  commentMode: boolean
  setCommentMode: (on: boolean) => void

  filter: CommentFilter
  setFilter: (filter: CommentFilter) => void
  /** Pins on the screens: by the panel filter, plus the open thread even if it doesn't match the filter. */
  pins: Comment[]
  selectedComment?: Comment
  /** From the list the canvas moves to the screen and shows it in the comment's theme; from a pin the user is already looking at it. */
  selectComment: (comment: Comment | undefined, from?: 'pin' | 'list') => void

  draft: DraftControls
  /**
   * Where the comment being typed can show right now. With no place, the text waits in a notice over the canvas.
   * panel: the field under a list, in the comment panel, the viewer or Play.
   */
  draftPlace?: 'canvas' | 'viewer' | 'panel'
  startComment: (node: PlacedNode, target: NewComment['target'], options?: { kind?: CommentKind; inPanel?: boolean }) => void
  /** Typed but unsaved texts: they survive closing the panel, collapsing a branch and a new iteration. */
  texts: Map<string, string>

  viewerNode?: PlacedNode
  /** Which screens the viewer pages through. Opened by a comparison from "What's new", only the changed ones until exit. */
  viewerScope: ViewerScope
  /** How the viewer compares with the previous iteration. It holds while paging through screens. */
  viewerView: CompareView
  setViewerView: (view: CompareView) => void
  /**
   * Without scope, a viewer that's already open keeps paging as before, and a newly opened one pages through all screens.
   * scope 'changed' puts the screenshots side by side right away: that's how a comparison is asked for.
   */
  openViewer: (nodeId: string, opener?: HTMLElement, scope?: ViewerScope) => void
  closeViewer: () => void
  viewerOpener: RefObject<HTMLElement | null>

  collapsedBranches: ReadonlySet<string>
  toggleBranch: (branchId: string) => void
  /** With a region, the canvas shows that part of the screen: the point or the whole area a comment is on. */
  showNode: (nodeId: string, region?: Region) => void
  /** Picked in a list or search: the screen gets selected and shown, and a panel over the canvas makes way. */
  goToScreen: (nodeId: string) => void
  /** Fit the screen in the free part of the canvas, zooming in or out. */
  fitNode: (nodeId: string) => void

  /** Going through the flow the way its user would. Unset outside Play. */
  play?: PlayPass
  /** opener gets the focus back if Play ends on a node the canvas has no title for. */
  startPlay: (nodeId: string, opener?: HTMLElement) => void
  setPlay: (pass: PlayPass) => void
  /** Leaves Play: the canvas moves to the node you stopped on and shows what the pass went through. */
  stopPlay: () => void
  playOpener: RefObject<HTMLElement | null>
  /** What the last pass went through. It holds until cleared, a new pass, another flow or another iteration. */
  played?: Walked
  clearPlayed: () => void

  /** Search or the list of keys, open over everything, the viewer included. */
  dialog?: CanvasDialog
  setDialog: (dialog: CanvasDialog | undefined) => void

  /** An error from an action whose form is already closed: there's nowhere beside it to show it. */
  reported?: string
  report: (message: string | undefined) => void
  /** What an action did when nothing on screen shows it, such as copying. It goes away by itself. */
  done?: ReactNode
  reportDone: (message: ReactNode) => void
  /** How sending this flow's comments to the agent ended. */
  sendResult?: string
  /** untilTaken: the result goes away by itself once the agent picks up the comments or publishes an iteration. */
  setSendResult: (message: string | undefined, untilTaken?: boolean) => void
  /** An iteration of this flow published while the canvas was open. Never set on first load. */
  fresh?: FreshIteration
  closeFresh: () => void
  /** The user came back to the tab: the mark in its title isn't needed anymore. */
  seeFresh: () => void
}

interface FreshIteration {
  number: number
  /** Published while the tab was hidden, and the user hasn't seen it yet. */
  unseen: boolean
}

const CanvasUiContext = createContext<CanvasUi | undefined>(undefined)

export function useCanvasUi(): CanvasUi {
  const value = use(CanvasUiContext)
  if (!value) throw new Error('useCanvasUi called outside CanvasUiProvider')
  return value
}

export function CanvasUiProvider({ children }: { children: ReactNode }) {
  const canvas = useCanvas()
  const { flow, iteration, canComment, comments, everyComment, selectNode } = canvas
  const { screenTheme, setScreenTheme, showScreenTheme } = useScreenTheme(iteration)
  const anyComments = everyComment.length > 0
  const hasComments = !isShared || anyComments
  // On the first iteration an empty panel teaches how to place pins; on later ones, what changed on the canvas matters more.
  // The comments themselves arrive after the iteration. The count from the flow sets the panel right at once, without a flicker.
  const commented = anyComments || (flow?.activeComments ?? 0) > 0
  const panels = usePanels(hasComments, commented || iteration === undefined || iteration.iteration === 1)
  const viewport = useViewportControls(panels.covered)

  const [texts] = useState(() => new Map<string, string>())
  const draft = useDraft(texts)
  const onLeave = useEffectEvent((event: BeforeUnloadEvent) => {
    // An edit is kept from the moment it opens: until its text changes, there's nothing to lose.
    const saved = new Map(everyComment.map((comment) => [editKey(comment.id), firstText(comment).trim()]))
    const unsaved = [...texts].some(([key, text]) => text.trim() !== '' && text.trim() !== saved.get(key))
    if (unsaved) event.preventDefault()
  })
  useEffect(() => {
    if (isShared) return
    window.addEventListener('beforeunload', onLeave)
    return () => window.removeEventListener('beforeunload', onLeave)
  }, [])
  const [wantsComment, setWantsComment] = useState(false)
  const [filter, setFilter] = useState<CommentFilter>('active')
  const [selectedId, setSelectedId] = useState<string>()
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set())
  const [viewerNodeId, setViewerNodeId] = useState<string>()
  const [viewerScope, setViewerScope] = useState<ViewerScope>('all')
  const [viewerView, setViewerView] = useState<CompareView>('after')
  const viewerOpener = useRef<HTMLElement>(null)
  const [reported, report] = useState<string>()
  const [done, reportDone] = useState<ReactNode>()
  const [dialog, setDialog] = useState<CanvasDialog>()
  const [pass, setPass] = useState<PlayPass>()
  const [walkedPass, setWalkedPass] = useState<Walked & { flowId: string; iteration: number }>()
  const playOpener = useRef<HTMLElement>(null)
  const [sendResult, setSendResult] = useState<{ flowId: string; text: string; latest?: number }>()
  const [seen, setSeen] = useState<{ flowId: string; latest: number }>()
  const [fresh, setFresh] = useState<FreshIteration & { flowId: string }>()

  if (flow && (seen?.flowId !== flow.flowId || seen.latest !== flow.latestIteration)) {
    setSeen({ flowId: flow.flowId, latest: flow.latestIteration })
    // First load and switching flows announce nothing: only what was published while you watched is new.
    if (seen?.flowId === flow.flowId && flow.latestIteration > seen.latest) {
      setFresh({ flowId: flow.flowId, number: flow.latestIteration, unseen: document.hidden })
    }
  }
  if (
    sendResult?.latest !== undefined &&
    flow?.flowId === sendResult.flowId &&
    (flow.openComments === 0 || flow.latestIteration !== sendResult.latest)
  ) {
    setSendResult(undefined)
  }
  const seeFresh = useCallback(() => setFresh((current) => current && { ...current, unseen: false }), [])

  const commentMode = wantsComment && canComment
  const setCommentMode = useCallback(
    (on: boolean) => {
      setWantsComment(on)
      if (!on) return draft.dropEmpty()
      // With the "Resolved" filter a new pin would vanish from the canvas right after saving.
      setFilter('active')
      panels.closeOverlay()
    },
    [panels, draft],
  )
  // Moving to an older iteration turns the mode off for good, not until you come back.
  if (wantsComment && iteration && !canComment) {
    setWantsComment(false)
    draft.dropEmpty()
  }

  const selectedComment = everyComment.find((comment) => comment.id === selectedId)
  const pins = comments.filter(
    (comment) => isClosed(comment) === (filter === 'closed') || comment.id === selectedId,
  )

  // The screen is gone in the new iteration: the viewer closes for good, not until a later one brings the screen back.
  const viewerNode = iteration?.nodes.find((node) => node.id === viewerNodeId)
  if (viewerNodeId && iteration && !viewerNode) setViewerNodeId(undefined)

  const flowId = flow?.flowId
  // A pass and its marks belong to the iteration they walked: in another one the screens and transitions differ.
  const ofShown = <T extends { flowId: string; iteration: number }>(item: T | undefined): T | undefined =>
    item && item.flowId === flowId && item.iteration === iteration?.iteration ? item : undefined
  const play = ofShown(pass)
  const played = ofShown(walkedPass)
  // Play ended with the iteration it walked: coming back to that iteration mustn't reopen it.
  if (pass && !play) setPass(undefined)

  const collapsedBranches = useMemo(() => {
    const prefix = `${flowId}/`
    return new Set([...collapsed].filter((key) => key.startsWith(prefix)).map((key) => key.slice(prefix.length)))
  }, [collapsed, flowId])

  const toggleBranch = (branchId: string) => {
    const key = `${flowId}/${branchId}`
    setCollapsed((current) => {
      const next = new Set(current)
      if (!next.delete(key)) next.add(key)
      return next
    })
  }

  const expandTo = (nodeId: string) => {
    const node = iteration?.nodes.find((item) => item.id === nodeId)
    if (node?.branchId && collapsedBranches.has(node.branchId)) toggleBranch(node.branchId)
    return node
  }

  const showNode: CanvasUi['showNode'] = (nodeId, region) => {
    const node = expandTo(nodeId)
    if (node) viewport.goTo(region ? around(node, region) : node)
  }

  const goToScreen: CanvasUi['goToScreen'] = (nodeId) => {
    // A panel closed from inside hands focus to its button. A window over it, such as search, would return focus
    // into the closed panel and leave it nowhere.
    const active = document.activeElement
    const strands = !panels.docked && (panels.flows || panels.comments) && !active?.closest('[data-panel]')
    draft.dropEmpty()
    selectNode(nodeId)
    panels.closeOverlay()
    showNode(nodeId)
    if (strands) requestAnimationFrame(() => cardHeaderOf(nodeId)?.focus({ preventScroll: true }))
  }

  const selectComment: CanvasUi['selectComment'] = (comment, from = 'list') => {
    setSelectedId(comment?.id)
    if (!comment) return
    draft.dropEmpty()
    const nodeId = commentNodeId(comment)
    const node = iteration?.nodes.find((item) => item.id === nodeId)
    if (node) {
      selectNode(node.id)
      if (from === 'list' && node.assetDark && comment.context.theme) showScreenTheme(comment.context.theme)
      if (from === 'list' && !viewerNode) showNode(node.id, regionOf(comment.target))
    }
    if (from === 'pin' && !viewerNode) panels.set('comments', true)
  }

  const value: CanvasUi = {
    canvas,
    panels,
    viewport,
    screenTheme,
    setScreenTheme,
    hasComments,
    commentMode,
    setCommentMode,
    filter,
    setFilter,
    pins,
    selectedComment,
    selectComment,
    draft,
    draftPlace: draftPlace(),
    startComment: (node, target, options) => {
      if (!flow || !iteration) return
      setFilter('active')
      draft.start(
        {
          flowId: flow.flowId,
          flowTitle: flow.title,
          iteration: iteration.iteration,
          nodeId: node.id,
          nodeTitle: node.title,
          target,
          theme: node.assetDark && shownVersion(node, screenTheme).theme,
          inPanel: options?.inPanel ?? false,
        },
        options?.kind,
      )
    },
    texts,
    viewerNode,
    viewerScope,
    viewerView,
    setViewerView,
    openViewer: (nodeId, opener, scope) => {
      viewerOpener.current = opener ?? null
      draft.dropEmpty()
      selectNode(nodeId)
      setViewerNodeId(nodeId)
      setViewerScope(scope ?? (viewerNode ? viewerScope : 'all'))
      // Going through screens with "Slider" opens the next screen with it too.
      if (scope === 'changed') setViewerView((view) => (viewerNode && view !== 'after' ? view : 'side'))
      else if (!viewerNode) setViewerView('after')
    },
    closeViewer: () => {
      draft.dropEmpty()
      setViewerNodeId(undefined)
    },
    viewerOpener,
    collapsedBranches,
    toggleBranch,
    showNode,
    goToScreen,
    fitNode: (nodeId) => {
      const node = expandTo(nodeId)
      if (node) viewport.fit(node)
    },
    play,
    startPlay: (nodeId, opener) => {
      if (!flow || !iteration) return
      playOpener.current = opener ?? null
      draft.dropEmpty()
      setDialog(undefined)
      setWalkedPass(undefined)
      setPass(startPass(flow.flowId, iteration.iteration, nodeId))
    },
    setPlay: setPass,
    stopPlay: () => {
      draft.dropEmpty()
      setPass(undefined)
      if (!play || !iteration) return
      setWalkedPass({ flowId: play.flowId, iteration: play.iteration, ...walked(play, iteration) })
      const { nodeId } = currentStep(play)
      selectNode(nodeId)
      showNode(nodeId)
    },
    playOpener,
    played,
    clearPlayed: () => setWalkedPass(undefined),
    dialog,
    setDialog,
    reported,
    report,
    done,
    reportDone,
    sendResult: sendResult?.flowId === flowId ? sendResult?.text : undefined,
    setSendResult: (text, untilTaken = false) =>
      setSendResult(
        text && flow ? { flowId: flow.flowId, text, latest: untilTaken ? flow.latestIteration : undefined } : undefined,
      ),
    fresh: fresh?.flowId === flowId ? fresh : undefined,
    closeFresh: () => setFresh(undefined),
    seeFresh,
  }

  function draftPlace(): CanvasUi['draftPlace'] {
    if (!draft.draft || !canComment || draft.draft.flowId !== flowId) return undefined
    const node = iteration?.nodes.find((item) => item.id === draft.draft?.nodeId)
    if (!node || (viewerNode && viewerNode.id !== node.id)) return undefined
    if (draft.draft.inPanel) return panelShowsFieldFor(node) ? 'panel' : undefined
    if (viewerNode) return 'viewer'
    // A pin's form on the canvas would wait unseen under Play: its text waits for Play to end.
    if (play) return undefined
    return node.branchId && collapsedBranches.has(node.branchId) ? undefined : 'canvas'
  }

  /**
   * The new comment field sits under the list. With a thread open, the reply field takes its place.
   * Play covers the canvas and its panel and has a field of its own, for the screen of the step.
   */
  function panelShowsFieldFor(node: PlacedNode): boolean {
    if (viewerNode) return !selectedComment || commentNodeId(selectedComment) !== node.id
    if (play) return currentStep(play).nodeId === node.id
    return panels.comments && canvas.selectedNodeId === node.id && !selectedComment
  }

  return <CanvasUiContext value={value}>{children}</CanvasUiContext>
}

function around(node: PlacedNode, region: Region): Rect {
  const picture = pictureRect(node)
  const x = picture.x + (picture.width * region.x) / 100
  const y = picture.y + (picture.height * region.y) / 100
  const w = (picture.width * region.w) / 100
  const h = (picture.height * region.h) / 100
  const width = Math.max(Math.min(node.width, AROUND_POINT.width), w * AROUND_AREA)
  const height = Math.max(Math.min(node.height, AROUND_POINT.height), h * AROUND_AREA)
  return { x: x + w / 2 - width / 2, y: y + h / 2 - height / 2, width, height }
}
