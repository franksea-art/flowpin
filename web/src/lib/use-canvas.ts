import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { AppState, CanvasComment, FlowSummary } from '@shared/api'
import { commentsOnIteration, hasUnsent } from '@shared/pins'
import type { Comment, CommentKind, Iteration, NewComment, SendMode } from '@shared/schema'
import { api, ApiError, isShared, subscribe } from './api'

interface Selection {
  flowId?: string
  /** Not set: always the latest one, and the canvas moves to a new iteration by itself after a publish. */
  iteration?: number
  nodeId?: string
}

function readSelection(): Selection {
  const params = new URLSearchParams(location.search)
  return {
    flowId: params.get('flow') ?? undefined,
    iteration: Number(params.get('iteration')) || undefined,
    nodeId: params.get('node') ?? undefined,
  }
}

function writeSelection(selection: Selection): void {
  // Chrome doesn't let a file opened with a double click change its address.
  if (isShared) return
  const url = new URL(location.href)
  const set = (key: string, value: string | undefined) =>
    value === undefined ? url.searchParams.delete(key) : url.searchParams.set(key, value)
  set('flow', selection.flowId)
  set('iteration', selection.iteration?.toString())
  set('node', selection.nodeId)
  history.replaceState(null, '', url)
}

interface Failure {
  status: 'unauthorized' | 'failed'
  message: string
}

const NONE: ReadonlySet<string> = new Set()

type Failures = Partial<Record<'state' | 'iteration' | 'comments' | 'approved', Failure>>

export interface Canvas {
  /** unauthorized: the address has no token or a wrong one; failed: the data couldn't be read, the reason is in error. */
  status: 'loading' | 'ready' | 'unauthorized' | 'failed'
  error?: string
  /** Connected to the server: the agent's changes arrive by themselves. */
  online: boolean
  state?: AppState
  flow?: FlowSummary
  iteration?: Iteration
  /** The latest iteration is shown. */
  isLatest: boolean
  /** Comments can be written and resolved: it's the latest iteration, and the canvas is open from the server, not from a shared file. */
  canComment: boolean
  /** Comments whose pins are visible on this iteration, resolved ones included. */
  comments: CanvasComment[]
  /** Comments whose screens no longer exist in this iteration. */
  lostComments: CanvasComment[]
  /** Both of the above. */
  everyComment: CanvasComment[]
  /** Ids of the screens marked "Looks good". The server drops a screen from here once it changes or gets a new change request. */
  approved: ReadonlySet<string>
  /** The number in the "Send to agent (N)" button. */
  unsentCount: number
  selectedNodeId?: string
  selectFlow: (flowId: string) => void
  selectIteration: (n: number) => void
  selectNode: (nodeId: string | undefined) => void
  /** Reload everything after a failure. */
  retry: () => void
  /** Actions throw an ApiError with a text for the person. */
  addComment: (comment: Omit<NewComment, 'iteration'>) => Promise<Comment>
  editDraft: (id: string, patch: { text?: string; kind?: CommentKind }) => Promise<void>
  deleteDraft: (id: string) => Promise<void>
  reply: (id: string, text: string) => Promise<void>
  deleteUnsentReply: (id: string) => Promise<void>
  resolve: (id: string) => Promise<void>
  reopen: (id: string) => Promise<void>
  /** "Looks good" on a screen, on or off. Only screens with a picture take it, and only where canComment. */
  setApproved: (nodeId: string, on: boolean) => Promise<void>
  /** Returns how many comments were sent. */
  send: () => Promise<number>
  setSendMode: (mode: SendMode) => Promise<void>
}

export function useCanvas(): Canvas {
  const [selection, setSelection] = useState(readSelection)
  const [state, setState] = useState<AppState>()
  const [iteration, setIteration] = useState<Iteration>()
  const [allComments, setAllComments] = useState<{ flowId: string; items: CanvasComment[] }>()
  const [approvedScreens, setApprovedScreens] = useState<{ flowId: string; iteration: number; ids: ReadonlySet<string> }>()
  const [online, setOnline] = useState(true)
  const [attempt, setAttempt] = useState(0)
  const missedIteration = useRef(false)
  // Every request has its own error: a successful load clears only its own.
  const [failures, setFailures] = useState<Failures>({})

  useEffect(() => writeSelection(selection), [selection])

  const flow = state?.flows.find((item) => item.flowId === selection.flowId) ?? state?.flows[0]
  const flowId = flow?.flowId
  // The newest publish is first in the list: without this, one in another flow would take the person there.
  if (flowId && !selection.flowId) setSelection((current) => ({ ...current, flowId }))
  const number = flow && selection.iteration && flow.iterations.includes(selection.iteration) ? selection.iteration : flow?.latestIteration

  const settle = useCallback((source: keyof Failures, error?: unknown) => {
    // The server is restarting: the old data stays on screen, online tells about the connection.
    if (error instanceof ApiError && error.status === 0) return setOnline(false)
    const failure: Failure | undefined = error === undefined
      ? undefined
      : {
          status: error instanceof ApiError && error.status === 401 ? 'unauthorized' : 'failed',
          message: error instanceof Error ? error.message : String(error),
        }
    setFailures((current) => (current[source] === failure ? current : { ...current, [source]: failure }))
  }, [])

  // The event handler needs the current flow, but the socket can't reconnect on every selection.
  const currentFlow = useRef(flowId)
  const currentNumber = useRef(number)
  useEffect(() => {
    currentFlow.current = flowId
    currentNumber.current = number
  }, [flowId, number])

  // Responses may arrive out of order. A late one must not overwrite a fresher one.
  const order = useRef({ sent: 0, state: 0, comments: 0, approved: 0 })

  const loadState = useCallback(async () => {
    const number = ++order.current.sent
    const isStale = () => number < order.current.state
    try {
      const value = await api.state()
      if (isStale()) return
      order.current.state = number
      setState(value)
      settle('state')
    } catch (error) {
      if (!isStale()) settle('state', error)
    }
  }, [settle])

  const loadComments = useCallback(
    async (id: string) => {
      const number = ++order.current.sent
      const isStale = () => number < order.current.comments || id !== currentFlow.current
      try {
        const items = await api.comments(id)
        if (isStale()) return
        order.current.comments = number
        setAllComments({ flowId: id, items })
        settle('comments')
      } catch (error) {
        if (!isStale()) settle('comments', error)
      }
    },
    [settle],
  )

  const loadApproved = useCallback(async () => {
    const [id, n] = [currentFlow.current, currentNumber.current]
    if (!id || !n) return
    const number = ++order.current.sent
    const isStale = () => number < order.current.approved || id !== currentFlow.current || n !== currentNumber.current
    try {
      const ids = await api.approved(id, n)
      if (isStale()) return
      order.current.approved = number
      setApprovedScreens({ flowId: id, iteration: n, ids: new Set(ids) })
      settle('approved')
    } catch (error) {
      if (isStale()) return
      // Marks of another iteration only stand in while these load.
      setApprovedScreens((current) => (current?.flowId === id && current.iteration === n ? current : undefined))
      settle('approved', error)
    }
  }, [settle])

  /** A comment can take "Looks good" off a screen, so the two always load together. */
  const loadReview = useCallback(async () => {
    await Promise.all([currentFlow.current ? loadComments(currentFlow.current) : undefined, loadApproved()])
  }, [loadComments, loadApproved])

  useEffect(
    () =>
      subscribe({
        onOpen: () => {
          setOnline(true)
          void loadState()
          void loadReview()
          if (missedIteration.current) setAttempt((n) => n + 1)
        },
        onClose: () => {
          setOnline(false)
          // A socket with a wrong token just closes. A regular request will show the reason.
          void loadState()
        },
        onEvent: (event) => {
          void loadState()
          if ((event.type === 'comments' || event.type === 'approvals') && event.flowId === currentFlow.current) void loadReview()
        },
      }),
    [loadState, loadReview],
  )

  useEffect(() => {
    if (flowId) void loadComments(flowId)
  }, [flowId, loadComments])

  useEffect(() => {
    if (flowId && number) void loadApproved()
  }, [flowId, number, loadApproved])

  useEffect(() => {
    if (!flowId || !number) return
    let stale = false
    missedIteration.current = false
    api.iteration(flowId, number).then(
      (value) => {
        if (stale) return
        setIteration(value)
        settle('iteration')
      },
      (error: unknown) => {
        if (stale) return
        // Picked while the server was away: asked for again once the connection is back.
        missedIteration.current = true
        settle('iteration', error)
      },
    )
    return () => {
      stale = true
    }
  }, [flowId, number, attempt, settle])

  // While another flow loads, the previous one isn't shown: pins and screens must come from the same flow.
  const shown = iteration?.flowId === flowId ? iteration : undefined
  const items = useMemo(() => (allComments && allComments.flowId === flowId ? allComments.items : []), [allComments, flowId])
  const { placed, lost, every, leaving } = useMemo(() => {
    const { placed, lost } = shown ? commentsOnIteration(items, shown) : { placed: [], lost: [] }
    const every = [...placed, ...lost]
    // Someone else's comment leaves only from in front of the person's eyes, their own from any iteration. If a merge
    // brought two with one number, the list opens only the first.
    const isSeen = (item: CanvasComment) => every.find(({ id }) => id === item.id) === item
    const leaving = items.filter((item) => hasUnsent(item) && (!item.fromRepository || isSeen(item)))
    return { placed, lost, every, leaving }
  }, [items, shown])

  const refresh = useCallback(async () => {
    await Promise.all([loadState(), loadReview()])
  }, [loadState, loadReview])

  const actions = useMemo(() => {
    const run =
      <Args extends unknown[]>(call: (...args: Args) => Promise<unknown>) =>
      async (...args: Args): Promise<void> => {
        await call(...args)
        await refresh()
      }
    /** For actions on a comment: the number alone may repeat in another flow. */
    const inFlow = <Args extends unknown[]>(call: (flowId: string, ...args: Args) => Promise<unknown>) =>
      run(async (...args: Args) => {
        if (!flowId) throw new ApiError('The flow is still loading', 0)
        await call(flowId, ...args)
      })
    return {
      editDraft: inFlow(api.editDraft),
      deleteDraft: inFlow(api.deleteDraft),
      reply: inFlow(api.reply),
      deleteUnsentReply: inFlow(api.deleteUnsentReply),
      resolve: inFlow(api.resolve),
      reopen: inFlow(api.reopen),
      setSendMode: run(api.setSendMode),
      selectFlow: (id: string) => setSelection({ flowId: id }),
      selectNode: (nodeId: string | undefined) => setSelection((current) => ({ ...current, nodeId })),
    }
  }, [flowId, refresh])

  const latest = flow?.latestIteration
  const failure = failures.state ?? failures.iteration ?? failures.comments ?? failures.approved
  const status = failure?.status ?? (!state || (flow && !shown) ? 'loading' : 'ready')

  return {
    ...actions,
    status,
    error: failure?.message,
    online,
    state,
    flow,
    iteration: shown,
    // By the person's choice, not by what is loaded: while a new iteration is on its way, the canvas doesn't count as old.
    isLatest: shown !== undefined && number === latest,
    canComment: !isShared && shown !== undefined && number === latest,
    comments: placed,
    lostComments: lost,
    everyComment: every,
    // Until the marks of the picked iteration arrive, the previous ones stay: otherwise all of them blink on every switch.
    approved: approvedScreens?.flowId === flowId && approvedScreens ? approvedScreens.ids : NONE,
    unsentCount: leaving.length,
    selectedNodeId: selection.nodeId,
    selectIteration: (n) =>
      setSelection((current) => ({ ...current, flowId, iteration: n === latest ? undefined : n })),
    retry: () => {
      setAttempt((n) => n + 1)
      void refresh()
    },
    addComment: async (comment) => {
      if (!flowId || !shown) throw new ApiError('The flow is still loading', 0)
      const created = await api.createComment(flowId, { ...comment, iteration: shown.iteration })
      await refresh()
      return created
    },
    setApproved: async (nodeId, on) => {
      if (!flowId || !shown) throw new ApiError('The flow is still loading', 0)
      await (on ? api.approve(flowId, nodeId, shown.iteration) : api.unapprove(flowId, nodeId))
      await refresh()
    },
    send: async () => {
      if (!flowId) return 0
      const { sent } = await api.send(flowId, leaving.flatMap((item) => item.fromRepository ?? []))
      await refresh()
      return sent.length
    },
  }
}
