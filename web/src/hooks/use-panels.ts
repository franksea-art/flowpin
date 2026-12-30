import { useCallback, useLayoutEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { readSetting, saveSetting } from '@/lib/settings'
import { canvasSideLimit, clampSide, parseSideWidth, showSideWidth, sideCss, viewerSideLimit } from '@/lib/side-width'
import { useDense, useMediaQuery } from './use-media-query'

export type PanelName = 'flows' | 'comments'

/** How much of the canvas plaques cover on each side, in screen pixels. */
export interface Covered {
  top: number
  right: number
  bottom: number
  left: number
}

/** Where the minimap sits, in screen pixels. */
interface MapBox {
  left: number
  bottom: number
  width: number
  height: number
}

/** The right column: the width the person picked, and how wide each place lets it be. */
interface SideColumn {
  width: number
  /** Beside the canvas, and in the viewer and Play. At SIDE_MIN there's no room to widen the column. */
  limit: { canvas: number; viewer: number }
  resize: (width: number) => void
}

export interface Panels {
  /** Panels sit at the sides. On a narrow screen only one is open, and it covers the canvas. */
  docked: boolean
  flows: boolean
  comments: boolean
  covered: Covered
  /** covered.right as a CSS length: unlike the number, it follows the column while it's being dragged. */
  coveredRight: string
  /** The same in the viewer, which has its own plaques: the name on top, neighboring screens and size at the bottom. */
  viewerCovered: Covered
  /** The minimap in the bottom corner, under the tool column. Unset when hidden or when the screen is too narrow. */
  map?: MapBox
  side: SideColumn
  toggleMap: () => void
  /** remember marks the user's own click: the comment panel keeps that choice after a reload. */
  set: (name: PanelName, open: boolean, remember?: boolean) => void
  /** Clear the canvas if a panel lies over it. */
  closeOverlay: () => void
}

const EDGE = 12
const GAP = 8
const FLOWS_WIDTH = 248
/** No wider: in a 1024 window with both panels the map would land on the zoom plaque. */
const MAP_SIZE = { width: 192, height: 128 }
const MAP_KEY = 'flowpin-mini-map'
const COMMENTS_KEY = 'flowpin-comments-panel'
const SIDE_KEY = 'flowpin-side-width'

function onWindowResize(notify: () => void) {
  addEventListener('resize', notify)
  return () => removeEventListener('resize', notify)
}

/**
 * Open panels. Until the user picks, width decides: on a laptop the flow list doesn't take room from the canvas.
 * hasComments: whether comments have a place at all; a shared file may have none.
 * commentsWanted: whether to open the comment panel without the user's choice; an empty one on the second iteration only takes room.
 */
export function usePanels(hasComments: boolean, commentsWanted: boolean): Panels {
  const docked = useMediaQuery('(min-width: 64rem)')
  const dense = useDense()
  const wide = useMediaQuery('(min-width: 90rem)')
  // In the viewer the screenshot and comments sit side by side sooner than panels by the canvas do; in classes, the same is sm:.
  const viewerSide = useMediaQuery('(min-width: 40rem)')
  const [chosen, setChosen] = useState<Partial<Record<PanelName, boolean>>>(() => {
    const saved = readSetting(COMMENTS_KEY)
    return saved === undefined ? {} : { comments: saved === 'shown' }
  })
  const [overlay, setOverlay] = useState<PanelName>()
  const [mapShown, setMapShown] = useState(() => readSetting(MAP_KEY) !== 'hidden')
  const [sideWidth, setSideWidth] = useState(() => parseSideWidth(readSetting(SIDE_KEY)))

  const set = useCallback(
    (name: PanelName, open: boolean, remember = false) => {
      if (!docked) return setOverlay((current) => (open ? name : current === name ? undefined : current))
      setChosen((current) => ({ ...current, [name]: open }))
      if (remember && name === 'comments') saveSetting(COMMENTS_KEY, open ? 'shown' : 'hidden')
    },
    [docked],
  )
  const closeOverlay = useCallback(() => setOverlay(undefined), [])
  const toggleMap = useCallback(() => {
    setMapShown(!mapShown)
    saveSetting(MAP_KEY, mapShown ? 'hidden' : 'shown')
  }, [mapShown])
  const resize = useCallback((width: number) => {
    setSideWidth(width)
    saveSetting(SIDE_KEY, String(width))
  }, [])

  useLayoutEffect(() => showSideWidth(sideWidth), [sideWidth])

  const flows = docked ? (chosen.flows ?? wide) : overlay === 'flows'
  const comments = hasComments && (docked ? (chosen.comments ?? commentsWanted) : overlay === 'comments')
  const left = EDGE + (flows ? FLOWS_WIDTH + GAP : 0)
  // The minimap counts even when it's hidden: pressing M shouldn't change the column's width.
  const canvasLimit = useSyncExternalStore(onWindowResize, () =>
    canvasSideLimit(innerWidth, left + MAP_SIZE.width + EDGE),
  )
  const viewerLimit = useSyncExternalStore(onWindowResize, () => viewerSideLimit(innerWidth))

  return useMemo(() => {
    const bar = dense ? 36 : 44
    const column = docked && comments
    return {
      docked,
      flows,
      comments,
      covered: {
        top: EDGE + bar,
        bottom: EDGE + bar,
        left: docked ? left + bar : 0,
        right: column ? EDGE + clampSide(sideWidth, canvasLimit) : 0,
      },
      coveredRight: column ? `calc(${sideCss(canvasLimit)} + ${EDGE}px)` : '0px',
      viewerCovered: {
        top: EDGE + bar,
        bottom: EDGE + bar,
        left: 0,
        right: viewerSide ? EDGE + clampSide(sideWidth, viewerLimit) : 0,
      },
      map: docked && mapShown ? { left, bottom: EDGE, ...MAP_SIZE } : undefined,
      side: { width: sideWidth, limit: { canvas: canvasLimit, viewer: viewerLimit }, resize },
      toggleMap,
      set,
      closeOverlay,
    }
  }, [
    docked,
    dense,
    viewerSide,
    flows,
    comments,
    left,
    mapShown,
    sideWidth,
    canvasLimit,
    viewerLimit,
    resize,
    toggleMap,
    set,
    closeOverlay,
  ])
}
