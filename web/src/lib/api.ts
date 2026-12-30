import {
  SHARED_FLOW_ID,
  shareFileName,
  TOKEN_HEADER,
  type AppState,
  type CanvasComment,
  type SendResult,
  type ServerEvent,
  type SharedFlow,
} from '@shared/api'
import type { Comment, CommentKind, Iteration, NewComment, SendMode } from '@shared/schema'

const token = new URLSearchParams(location.search).get('token') ?? ''

/** The canvas was opened from a shared file: the data is inside the page, there is no server, everything is view-only. */
const shared = readShared()
export const isShared = shared !== undefined

function readShared(): SharedFlow | undefined {
  const text = document.getElementById(SHARED_FLOW_ID)?.textContent
  return text ? (JSON.parse(text) as SharedFlow) : undefined
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

const NO_SERVER =
  'The Flowpin server isn’t responding. Ask the agent to open the canvas, or run flowpin serve in the project folder.'

/** A failure of the server itself often goes away, so the reason comes with advice to try again. */
function failure(status: number, error = `The server responded with ${status}`): ApiError {
  if (status < 500) return new ApiError(error, status)
  return new ApiError(`${/[.!?…]$/.test(error) ? error : `${error}.`} Try again.`, status)
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (shared) throw new ApiError('This file is view-only: nothing can be changed here', 405)
  const response = await fetch(`/api/${path}`, {
    method,
    headers: {
      [TOKEN_HEADER]: token,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => {
    throw new ApiError(NO_SERVER, 0)
  })
  const value = (await response.json().catch(() => ({}))) as T & { error?: string }
  if (!response.ok) throw failure(response.status, value.error)
  return value
}

const id = encodeURIComponent
const commentPath = (flowId: string, commentId: string) => `flows/${id(flowId)}/comments/${id(commentId)}`

export const api = {
  state: async (): Promise<AppState> => (shared ? shared.state : request('GET', 'state')),
  iteration: async (flowId: string, n: number): Promise<Iteration> =>
    shared ? shared.iteration : request('GET', `flows/${id(flowId)}/iterations/${n}`),
  comments: async (flowId: string): Promise<CanvasComment[]> =>
    shared ? shared.comments : request('GET', `flows/${id(flowId)}/comments`),
  /** Ids of the screens that hold their "Looks good" on this iteration. */
  approved: async (flowId: string, n: number): Promise<string[]> =>
    shared ? shared.approved : request('GET', `flows/${id(flowId)}/iterations/${n}/approved`),
  approve: (flowId: string, nodeId: string, iteration: number) =>
    request<unknown>('PUT', `flows/${id(flowId)}/approvals/${id(nodeId)}`, { iteration }),
  unapprove: (flowId: string, nodeId: string) =>
    request<unknown>('DELETE', `flows/${id(flowId)}/approvals/${id(nodeId)}`),
  createComment: (flowId: string, comment: NewComment) => request<Comment>('POST', `flows/${id(flowId)}/comments`, comment),
  /** fromRepository: fingerprints of the comments that came with the repository and leave together with the person's own. */
  send: (flowId: string, fromRepository: string[]) =>
    request<SendResult>('POST', `flows/${id(flowId)}/send`, { fromRepository }),
  editDraft: (flowId: string, commentId: string, patch: { text?: string; kind?: CommentKind }) =>
    request<Comment>('PATCH', commentPath(flowId, commentId), patch),
  deleteDraft: (flowId: string, commentId: string) => request<unknown>('DELETE', commentPath(flowId, commentId)),
  reply: (flowId: string, commentId: string, text: string) =>
    request<Comment>('POST', `${commentPath(flowId, commentId)}/reply`, { text }),
  deleteUnsentReply: (flowId: string, commentId: string) =>
    request<Comment>('DELETE', `${commentPath(flowId, commentId)}/reply`),
  resolve: (flowId: string, commentId: string) => request<Comment>('POST', `${commentPath(flowId, commentId)}/resolve`),
  reopen: (flowId: string, commentId: string) => request<Comment>('POST', `${commentPath(flowId, commentId)}/reopen`),
  setSendMode: (sendMode: SendMode) => request<unknown>('PATCH', 'config', { sendMode }),
}

/** The flow as a single HTML file, to share it. */
export async function shareFile(flowId: string, n: number, options: { comments: boolean }): Promise<File> {
  const path = `/api/flows/${id(flowId)}/iterations/${n}/share?comments=${options.comments ? 1 : 0}`
  const response = await fetch(path, { headers: { [TOKEN_HEADER]: token } }).catch(() => {
    throw new ApiError(NO_SERVER, 0)
  })
  if (!response.ok) {
    const { error } = (await response.json().catch(() => ({}))) as { error?: string }
    throw failure(response.status, error)
  }
  return new File([await response.blob()], shareFileName(flowId, n), { type: 'text/html' })
}

/** An image can't send a header, so the token goes in the address. */
export function assetUrl(file: string): string {
  // The file has no such picture: this address never opens, and the card shows a placeholder.
  if (shared) return shared.images[file] ?? 'data:,'
  return `/api/assets/${id(file)}?token=${id(token)}`
}

/** Holds a WebSocket and reconnects by itself. onOpen is the moment to reload everything: events were lost while offline. */
export function subscribe(handlers: {
  onEvent: (event: ServerEvent) => void
  onOpen: () => void
  onClose: () => void
}): () => void {
  if (shared) {
    handlers.onOpen()
    return () => {}
  }
  let socket: WebSocket | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let attempt = 0
  let stopped = false

  const connect = () => {
    socket = new WebSocket(`ws://${location.host}/ws?token=${id(token)}`)
    socket.onopen = () => {
      attempt = 0
      handlers.onOpen()
    }
    socket.onmessage = (message) => handlers.onEvent(JSON.parse(String(message.data)) as ServerEvent)
    socket.onclose = () => {
      if (stopped) return
      handlers.onClose()
      timer = setTimeout(connect, Math.min(10_000, 500 * 2 ** attempt++))
    }
  }
  connect()
  return () => {
    stopped = true
    clearTimeout(timer)
    socket?.close()
  }
}
