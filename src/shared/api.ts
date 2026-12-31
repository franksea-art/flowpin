import type { Comment, Config, FlowMeta, Iteration } from './schema.js'

/** The contract between the server and the canvas. */

export const TOKEN_HEADER = 'x-flowpin-token'

/** The longest comment or reply, in characters. */
export const TEXT_LIMIT = 10_000

export interface FlowSummary extends FlowMeta {
  iterations: number[]
  /** Sent, but the agent hasn't picked them up yet. */
  openComments: number
  /** Everything the person hasn't resolved. */
  activeComments: number
}

export interface AppState {
  project: { name: string; root: string }
  config: Config
  flows: FlowSummary[]
  agentWaiting: boolean
  /** When an agent last took comments, answered one or published, ISO 8601. Not set: not since the server started. */
  agentActedAt?: string
}

/** The data inside a shared file. The canvas in it works without a server and is view-only. */
export interface SharedFlow {
  /** As if the project had this one flow with this one iteration. */
  state: AppState
  iteration: Iteration
  comments: Comment[]
  /** Ids of the screens marked "Looks good". Empty when the file was made without comments. */
  approved: string[]
  /** Image name from Asset.file → data: URL. */
  images: Record<string, string>
}

/** The id of the tag that holds SharedFlow. No such tag means the canvas was opened from the server. */
export const SHARED_FLOW_ID = 'flowpin-shared'

export function shareFileName(flowId: string, iteration: number): string {
  return `${flowId}-${iteration}.html`
}

/** A comment as the server gives it to the canvas. */
export interface CanvasComment extends Comment {
  /**
   * It came with the repository, nobody wrote it on this computer. The agent gets its new words only after "Send to agent":
   * see isHeld. The value is a fingerprint of the words: the canvas sends it back, so only what the person saw leaves.
   */
  fromRepository?: string
}

export interface SendResult {
  sent: Comment[]
}

export type ServerEvent =
  | { type: 'flow'; flowId: string; iteration: number }
  | { type: 'comments'; flowId: string }
  | { type: 'approvals'; flowId: string }
  | { type: 'agent'; waiting: boolean }
  | { type: 'config' }
