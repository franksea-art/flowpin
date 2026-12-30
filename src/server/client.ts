import { TOKEN_HEADER, type FlowSummary } from '../shared/api.js'
import type { AgentStatus, Comment, FlowInput } from '../shared/schema.js'
import { UserError } from './errors.js'
import { ensureServer, type ServerAddress } from './instance.js'
import type { CommentFilter, Feedback, PublishResult } from './store.js'

/** A longer wait makes no sense: fetch in Node gives up on the first byte of a response after 300 s. */
export const MAX_CALL_SEC = 290

type Pending<T> = T & { pending: number }

export function agentFetch(
  { baseUrl, token }: ServerAddress,
  method: string,
  route: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<Response> {
  return fetch(`${baseUrl}/api/agent/${route}`, {
    method,
    headers: { [TOKEN_HEADER]: token, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  })
}

/**
 * Client for the agent side of the API. If the server is down or missing, starts it. The address is looked up for every
 * call and never remembered: another program could have taken the port since, and it would get the token.
 */
export class AgentClient {
  constructor(readonly root: string) {}

  publish(flow: FlowInput, client?: string) {
    return this.call<Pending<PublishResult & { url: string }>>('POST', 'publish', { flow, client })
  }

  comments(filter: CommentFilter & { acknowledge?: boolean }) {
    return this.call<Pending<Feedback>>('POST', 'comments', filter)
  }

  wait(flowId: string | undefined, timeoutSec: number, signal?: AbortSignal) {
    return this.call<Pending<Feedback>>('POST', 'wait', { flowId, timeoutSec }, signal)
  }

  reply(id: string, text: string, client?: string) {
    return this.call<Pending<{ comment: Comment }>>('POST', `comments/${encodeURIComponent(id)}/reply`, { text, client })
  }

  resolve(
    id: string,
    change: { status: AgentStatus; note?: string; fixedInIteration?: number },
    client?: string,
  ) {
    return this.call<Pending<{ comment: Comment }>>('POST', `comments/${encodeURIComponent(id)}/resolve`, {
      ...change,
      client,
    })
  }

  flows() {
    return this.call<Pending<{ flows: FlowSummary[] }>>('GET', 'flows')
  }

  private async call<T>(method: string, route: string, body?: unknown, signal?: AbortSignal): Promise<T> {
    const response = await agentFetch(await ensureServer(this.root), method, route, body, signal)
    const value = (await response.json()) as T & { error?: string }
    if (!response.ok) throw new UserError(value.error ?? `The server responded with ${response.status}`, response.status)
    return value
  }
}
