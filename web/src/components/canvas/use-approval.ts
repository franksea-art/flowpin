import { useMemo, useSyncExternalStore } from 'react'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import type { PlacedNode } from '@shared/schema'
import { APPROVED_LABEL, hasPicture } from './node-labels'

/** Said once wherever the person can meet it: on the card mark and the viewer button. */
export const APPROVAL_NOTE =
  'The agent gets this with your comments. It comes off when the screen changes or gets a new “Change” comment.'

interface Asked {
  flowId: string
  nodeId: string
  on: boolean
}

interface Store {
  /** Requests on their way to the server, with the state asked for. */
  asked: ReadonlyMap<string, Asked>
  /** For screen readers, in the place it was done. */
  said: Said
}

export type SayPlace = 'canvas' | 'viewer'

interface Said {
  text: string
  place: SayPlace
}

// One store for the card menu, the viewer button and G: whichever sent the request, the others must not send a second one.
let store: Store = { asked: new Map(), said: { text: '', place: 'canvas' } }
const listeners = new Set<() => void>()

function update(change: (current: Store) => Store) {
  store = change(store)
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function getStore() {
  return store
}

const keyOf = (flowId: string, nodeId: string) => JSON.stringify([flowId, nodeId])

function setAsked(flowId: string, nodeId: string, on: boolean | undefined) {
  update((current) => {
    const asked = new Map(current.asked)
    if (on === undefined) asked.delete(keyOf(flowId, nodeId))
    else asked.set(keyOf(flowId, nodeId), { flowId, nodeId, on })
    return { ...current, asked }
  })
}

export function say(text: string, place: SayPlace) {
  update((current) => ({ ...current, said: { text, place } }))
}

export function useSaid(): Said {
  return useSyncExternalStore(subscribe, getStore).said
}

export interface Approval {
  /** Screens marked "Looks good" on the shown iteration. While a request runs, a screen counts as asked. */
  approved: ReadonlySet<string>
  pending: (nodeId: string) => boolean
  /** Only a screen with a picture or text, on the latest iteration of a live canvas. */
  canApprove: (node: PlacedNode) => boolean
  /** announce: false where the pressed button itself tells screen readers the new state. */
  toggle: (node: PlacedNode, options?: { announce?: boolean }) => void
}

export function useApproval(): Approval {
  const { canvas, report, viewerNode } = useCanvasUi()
  const { asked } = useSyncExternalStore(subscribe, getStore)
  const flowId = canvas.flow?.flowId
  const shown = canvas.approved

  const approved = useMemo(() => {
    const here = [...asked.values()].filter((item) => item.flowId === flowId)
    if (here.length === 0) return shown
    const ids = new Set(shown)
    for (const { nodeId, on } of here) {
      if (on) ids.add(nodeId)
      else ids.delete(nodeId)
    }
    return ids
  }, [asked, flowId, shown])

  const canApprove = (node: PlacedNode) => canvas.canComment && hasPicture(node)
  const pending = (nodeId: string) => flowId !== undefined && asked.has(keyOf(flowId, nodeId))

  const toggle = (node: PlacedNode, { announce = true } = {}) => {
    // The store itself, not this render's copy: a double click arrives before the next render.
    if (!flowId || !canApprove(node) || store.asked.has(keyOf(flowId, node.id))) return
    const on = !approved.has(node.id)
    const place = viewerNode ? 'viewer' : 'canvas'
    report(undefined)
    setAsked(flowId, node.id, on)
    canvas.setApproved(node.id, on).then(
      () => {
        setAsked(flowId, node.id, undefined)
        if (announce) {
          say(on ? `“${node.title}” looks good.` : `Took “${APPROVED_LABEL}” off “${node.title}”.`, place)
        }
      },
      (error: unknown) => {
        setAsked(flowId, node.id, undefined)
        const reason = error instanceof Error ? error.message : String(error)
        report(`Couldn’t ${on ? 'mark' : 'unmark'} “${node.title}”. ${reason}`)
      },
    )
  }

  return { approved, pending, canApprove, toggle }
}
