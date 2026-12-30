import { EventEmitter } from 'node:events'
import { readdir } from 'node:fs/promises'
import path from 'node:path'
import type { CanvasComment, FlowSummary, ServerEvent } from '../shared/api.js'
import { commentNodeId, commentsOnIteration, hasUnsent, isHeld } from '../shared/pins.js'
import {
  ApprovalSchema,
  CommentSchema,
  ConfigSchema,
  FlowMetaSchema,
  IdSchema,
  IterationSchema,
  type AgentStatus,
  type Approval,
  type Comment,
  type CommentKind,
  type Config,
  type FlowInput,
  type FlowMeta,
  type Iteration,
  type NewComment,
  type ScreenTheme,
  type StatusFilter,
  type ThreadMessage,
} from '../shared/schema.js'
import { withoutSecrets } from './addresses.js'
import { approvedIds, lookOf } from './approvals.js'
import { textExcerpt, writeCrop } from './crops.js'
import { UserError } from './errors.js'
import { readJson, readPicture, sha256, writeJsonAtomic } from './files.js'
import { layoutFlow, type UnplacedNode } from './layout.js'
import { OwnComments, printOf } from './own.js'
import { checkGraph, prepareNodes } from './prepare.js'
import { projectPaths, type ProjectPaths } from './project.js'

const CommentsSchema = CommentSchema.array()
const ApprovalsSchema = ApprovalSchema.array()
/** The schema allows nine digits. */
const LARGEST_NUMBER = 999_999_999
/** Characters no screen shows and a language model reads: a way to hide text inside a harmless comment. */
const INVISIBLE = /[\u{E0000}-\u{E0FFF}]/gu

export interface PublishResult {
  flowId: string
  iteration: number
  carried: string[]
  lost: string[]
  /** Screens the person marked "Looks good", and the ones that lost the mark: they changed or are gone. */
  approved: string[]
  approvalLost: string[]
  warnings: string[]
}

export interface CommentFilter {
  flowId?: string
  status?: StatusFilter
  since?: string
}

/** What the agent gets from the person. */
export interface Feedback {
  comments: Comment[]
  /** The screens marked "Looks good", by flow. */
  approved: Record<string, string[]>
  /** How many comments came with the repository and wait for the person. The agent only learns the number. */
  held?: number
}

/** A change to a comment. undefined deletes it. */
type Edit = (comment: Comment, isOwn: boolean) => Comment | undefined | Promise<Comment | undefined>

/**
 * The .flowpin/ file storage. Changes run strictly one by one: both the agent and the canvas write.
 * Nothing is cached, so a git checkout under a running server is picked up by itself.
 */
export class Store {
  readonly paths: ProjectPaths
  readonly events = new EventEmitter<{ change: [ServerEvent]; sent: [] }>()
  private readonly own: OwnComments
  private queue: Promise<unknown> = Promise.resolve()

  constructor(root: string) {
    this.paths = projectPaths(root)
    this.own = new OwnComments(this.paths.ownComments)
  }

  private locked<T>(work: () => Promise<T>): Promise<T> {
    const run = this.queue.then(work)
    this.queue = run.catch(() => undefined)
    return run
  }

  // — Settings —

  async config(): Promise<Config> {
    return (await readJson(this.paths.config, ConfigSchema)) ?? ConfigSchema.parse({})
  }

  updateConfig(patch: Partial<Config>): Promise<Config> {
    return this.locked(async () => {
      const config = ConfigSchema.parse({ ...(await this.config()), ...patch })
      await writeJsonAtomic(this.paths.config, config)
      this.events.emit('change', { type: 'config' })
      return config
    })
  }

  // — Flows —

  async flowIds(): Promise<string[]> {
    const entries = await readdir(this.paths.flows, { withFileTypes: true }).catch(() => [])
    return entries.filter((entry) => entry.isDirectory() && IdSchema.safeParse(entry.name).success).map((entry) => entry.name)
  }

  async listFlows(): Promise<FlowSummary[]> {
    const flows = await Promise.all(
      (await this.flowIds()).map(async (flowId): Promise<FlowSummary | undefined> => {
        const meta = await readJson(this.paths.flowMeta(flowId), FlowMetaSchema)
        if (!meta) return undefined
        const comments = await this.comments(flowId)
        return {
          ...meta,
          iterations: await this.iterationNumbers(flowId),
          openComments: (await this.own.among(comments.filter(isOpen))).size,
          activeComments: comments.filter((comment) => comment.status !== 'resolved').length,
        }
      }),
    )
    return flows.filter((flow) => flow !== undefined).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }

  async iteration(flowId: string, n: number): Promise<Iteration> {
    const iteration = await readJson(this.paths.iteration(checkId(flowId), n), IterationSchema)
    if (!iteration) throw new UserError(`Flow “${flowId}” has no iteration ${n}`, 404)
    return iteration
  }

  private async iterationNumbers(flowId: string): Promise<number[]> {
    const files = await readdir(this.paths.iterations(flowId)).catch(() => [])
    return files
      .map((file) => Number(/^(\d+)\.json$/.exec(file)?.[1]))
      .filter((n) => n > 0)
      .sort((a, b) => a - b)
  }

  private async latestIteration(flowId: string): Promise<Iteration | undefined> {
    const last = (await this.iterationNumbers(flowId)).at(-1)
    return last === undefined ? undefined : this.iteration(flowId, last)
  }

  publish(input: FlowInput, publishedBy?: string): Promise<PublishResult> {
    return this.locked(async () => {
      const { edges, branches, warnings } = checkGraph(input)
      const previous = await this.latestIteration(input.flowId)
      const prepared = await prepareNodes(input, previous, this.paths)
      const layout = await layoutFlow(prepared.nodes, edges, branches)
      const now = new Date().toISOString()
      const ids = new Set(input.nodes.map((node) => node.id))

      const iteration: Iteration = {
        flowId: input.flowId,
        title: input.title,
        platform: input.platform,
        source: input.source?.repo ? { ...input.source, repo: withoutSecrets(input.source.repo) } : input.source,
        summary: input.summary,
        iteration: (previous?.iteration ?? 0) + 1,
        publishedAt: now,
        publishedBy,
        nodes: layout.nodes,
        edges,
        branches: layout.branches,
        removed: (previous?.nodes ?? [])
          .filter((node) => !ids.has(node.id))
          .map(({ id, title, kind }) => ({ id, title, kind })),
      }
      // Everything is read before the first write: an unreadable file must not leave an iteration the agent thinks failed.
      const meta = await readJson(this.paths.flowMeta(input.flowId), FlowMetaSchema)
      const comments = await this.comments(input.flowId)
      const approvals = await this.approvals(input.flowId)
      await writeJsonAtomic(this.paths.iteration(input.flowId, iteration.iteration), iteration)
      await writeJsonAtomic(this.paths.flowMeta(input.flowId), {
        flowId: input.flowId,
        title: input.title,
        platform: input.platform,
        latestIteration: iteration.iteration,
        createdAt: meta?.createdAt ?? now,
        updatedAt: now,
      } satisfies FlowMeta)

      const own = [...(await this.own.among(comments))]
      const active = own.filter((comment) => comment.status !== 'resolved' && comment.status !== 'draft')
      const { placed, lost } = commentsOnIteration(active, iteration)
      const approved = approvedIds(iteration, approvals, comments)
      const approvedBefore = previous ? approvedIds(previous, approvals, comments) : []
      this.events.emit('change', { type: 'flow', flowId: input.flowId, iteration: iteration.iteration })
      return {
        flowId: input.flowId,
        iteration: iteration.iteration,
        carried: placed.map((comment) => comment.id),
        lost: lost.map((comment) => comment.id),
        approved,
        approvalLost: approvedBefore.filter((id) => !approved.includes(id)),
        warnings: [...warnings, ...prepared.warnings],
      }
    })
  }

  // — Comments: shared —

  async comments(flowId: string): Promise<Comment[]> {
    const comments = await readJson(this.paths.comments(checkId(flowId)), CommentsSchema)
    // The folder decides which flow it is: the file can say anything.
    return (comments ?? []).map((comment) => ({ ...comment, flowId }))
  }

  /** Comments that came with the repository are marked: the person decides whether the agent gets them. */
  async commentsForCanvas(flowId: string): Promise<CanvasComment[]> {
    const comments = await this.comments(flowId)
    const own = await this.own.among(comments)
    return comments.map((comment) => (own.has(comment) ? comment : { ...comment, fromRepository: printOf(comment) }))
  }

  /** How many comments from the repository wait for the person, in one flow or in all of them. */
  async heldCount(flowId?: string): Promise<number> {
    const held = await Promise.all(
      (flowId ? [checkId(flowId)] : await this.flowIds()).map(async (id) => {
        const latest = (await this.iterationNumbers(id)).at(-1) ?? 0
        // The canvas doesn't show a comment on an iteration that isn't there.
        return (await this.commentsForCanvas(id)).filter((comment) => isHeld(comment) && comment.iteration <= latest)
      }),
    )
    return held.flat().length
  }

  private async allComments(): Promise<Comment[]> {
    return (await Promise.all((await this.flowIds()).map((flowId) => this.comments(flowId)))).flat()
  }

  /** Sent by the person, but not picked up by the agent yet. It rides along with other answers, so an unreadable file doesn't fail them. */
  async pendingCount(): Promise<number> {
    const comments = await Promise.all((await this.flowIds()).map((flowId) => this.comments(flowId).catch(() => [])))
    return (await this.own.among(comments.flat().filter(isOpen))).size
  }

  private async saveComments(flowId: string, comments: Comment[]): Promise<void> {
    await writeJsonAtomic(this.paths.comments(flowId), comments)
    this.events.emit('change', { type: 'comments', flowId })
  }

  /** Whoever changes a comment written here, it stays written here. Someone else's doesn't become the person's own. */
  private async change(flowId: string, comments: Comment[], current: Comment, edit: Edit): Promise<Comment | undefined> {
    const isOwn = (await this.own.among([current])).has(current)
    const next = await edit(current, isOwn)
    if (next && isOwn) await this.own.add([next])
    await this.saveComments(flowId, comments.flatMap((comment) => (comment === current ? (next ?? []) : comment)))
    return next
  }

  // — Comments: the person —

  /** With the flow: after a merge, two flows can have the same number, and the person means the one on the screen. */
  private editComment(flowId: string, id: string, edit: Edit): Promise<Comment | undefined> {
    return this.locked(async () => {
      const comments = await this.comments(flowId)
      const current = comments.find((comment) => comment.id === id)
      if (!current) throw noComment(id)
      return this.change(flowId, comments, current, edit)
    })
  }

  createComment(flowId: string, input: NewComment): Promise<Comment> {
    return this.locked(async () => {
      const iteration = await this.iteration(flowId, input.iteration)
      const node = iteration.nodes.find((item) => item.id === input.target.nodeId)
      if (!node) throw new UserError(`There is no screen “${input.target.nodeId}” in iteration ${input.iteration}`, 404)

      const id = await this.nextId()
      const instant = (await this.config()).sendMode === 'instant'
      const comment: Comment = {
        id,
        flowId,
        iteration: input.iteration,
        target: input.target,
        kind: input.kind,
        status: instant ? 'open' : 'draft',
        thread: [{ author: 'human', at: new Date().toISOString(), text: input.text }],
        context: contextOf(node, input.target, input.theme),
      }
      await this.own.add([comment])
      await this.saveComments(flowId, [...(await this.comments(flowId)), comment])
      if (instant) this.events.emit('sent')
      return comment
    })
  }

  /** Numbering is shared across the project: the agent replies by id alone, without the flow. */
  private async nextId(): Promise<string> {
    const taken = new Set((await this.allComments()).map((comment) => Number(comment.id.slice(2))))
    let number = Math.max(0, ...taken) + 1
    // The largest number can come from someone else's file, with no room after it.
    if (number > LARGEST_NUMBER) for (number = 1; taken.has(number); ) number++
    return `c_${number}`
  }

  editDraft(flowId: string, id: string, patch: { text?: string; kind?: CommentKind }): Promise<Comment | undefined> {
    return this.editComment(flowId, id, (comment) => {
      if (comment.status !== 'draft') throw new UserError('The agent already has this comment, so it can’t be edited. Reply in the thread', 409)
      const [first, ...rest] = comment.thread
      return { ...comment, kind: patch.kind ?? comment.kind, thread: [{ ...first!, text: patch.text ?? first!.text }, ...rest] }
    })
  }

  async deleteDraft(flowId: string, id: string): Promise<void> {
    await this.editComment(flowId, id, (comment) => {
      if (comment.status !== 'draft') throw new UserError('The agent already has this comment, so it can’t be deleted. Resolve the thread', 409)
      return undefined
    })
  }

  /**
   * The person's reply returns the thread to the agent: right away or with the batch, depending on the setting.
   * Someone else's thread always waits for "Send to agent": the agent would read all of it, not only the reply.
   */
  async humanReply(flowId: string, id: string, text: string): Promise<Comment | undefined> {
    const instant = (await this.config()).sendMode === 'instant'
    const comment = await this.editComment(flowId, id, (current, isOwn) => {
      if (current.status === 'draft') throw new UserError('This is a draft: edit its text instead', 409)
      const message = { author: 'human' as const, at: new Date().toISOString(), text }
      return instant && isOwn
        ? { ...reopen(current), thread: [...current.thread, message] }
        : { ...current, thread: [...current.thread, { ...message, unsent: true }] }
    })
    if (instant) this.events.emit('sent')
    return comment
  }

  async deleteUnsentReply(flowId: string, id: string): Promise<Comment | undefined> {
    return this.editComment(flowId, id, (comment) => {
      const thread = comment.thread.filter((message) => !message.unsent)
      return thread.length > 0 ? { ...comment, thread } : undefined
    })
  }

  /** Only the person can resolve a thread. */
  async resolve(flowId: string, id: string): Promise<Comment | undefined> {
    return this.editComment(flowId, id, async (comment) => {
      if (comment.status === 'draft') throw new UserError('A draft can be deleted or sent, there is nothing to resolve', 409)
      const meta = await readJson(this.paths.flowMeta(flowId), FlowMetaSchema)
      return {
        ...comment,
        status: 'resolved',
        // An unsent reply stays in the thread's history, but no longer goes to the agent.
        thread: withoutFlags(comment.thread),
        resolvedInIteration: meta?.latestIteration ?? comment.iteration,
      }
    })
  }

  async reopenByHuman(flowId: string, id: string): Promise<Comment | undefined> {
    const comment = await this.editComment(flowId, id, (current) => {
      if (current.status === 'draft') throw new UserError('This is a draft, it hasn’t been sent yet', 409)
      return reopen(current)
    })
    this.events.emit('sent')
    return comment
  }

  /**
   * The "Send to agent" button: this flow's drafts and unsent replies leave. The comments that came with the repository
   * leave only by fingerprint, exactly as the person saw them: git could have brought others since then.
   */
  async sendAll(flowId: string, seen: readonly string[] = []): Promise<Comment[]> {
    const sent = await this.locked(async () => {
      const changed: Comment[] = []
      const next: Comment[] = []
      for (const { fromRepository: print, ...comment } of await this.commentsForCanvas(flowId)) {
        const leaves = hasUnsent({ ...comment, fromRepository: print }) && (print === undefined || seen.includes(print))
        const result = leaves ? asSent(print === undefined ? comment : await this.asSeen(comment)) : comment
        if (leaves) changed.push(result)
        next.push(result)
      }
      if (changed.length === 0) return changed
      await this.own.add(changed)
      await this.saveComments(flowId, next)
      return changed
    })
    if (sent.length > 0) this.events.emit('sent')
    return sent
  }

  /** The canvas shows the words and the place. The rest of someone else's comment is made anew: nobody has seen it. */
  private async asSeen(comment: Comment): Promise<Comment> {
    const node = await this.nodeOf(comment)
    // A draft is shown as one message, and the author of the person's messages isn't named.
    const shown = comment.status === 'draft' ? comment.thread.slice(0, 1) : comment.thread
    return {
      ...comment,
      thread: shown.map(({ name, ...message }) => ({
        ...message,
        ...(message.author === 'agent' && { name }),
        text: message.text.replace(INVISIBLE, ''),
      })),
      context: node ? contextOf(node, comment.target, comment.context.theme) : {},
    }
  }

  // — Comments: the agent —

  /**
   * The agent knows only the number, so it's looked up among the comments the agent could have got. After a merge two flows
   * can have the same one: then it's the thread that isn't over.
   */
  private editForAgent(id: string, edit: Edit): Promise<Comment | undefined> {
    return this.locked(async () => {
      const found: { flowId: string; comments: Comment[]; current: Comment }[] = []
      for (const flowId of await this.flowIds()) {
        const comments = await this.comments(flowId)
        const own = await this.own.among(comments)
        const current = comments.find((comment) => comment.id === id && comment.status !== 'draft' && own.has(comment))
        if (current) found.push({ flowId, comments, current })
      }
      const match = found.find(({ current }) => current.status !== 'resolved') ?? found[0]
      if (!match) throw noComment(id)
      return this.change(match.flowId, match.comments, match.current, edit)
    })
  }

  /** Comments together with the marks. The marks are read first: if that fails, the comments stay open for the next try. */
  async feedback(filter: CommentFilter = {}, acknowledge = true): Promise<Feedback> {
    const approved = await this.approvedByFlow(filter.flowId ? [filter.flowId] : undefined)
    const held = await this.heldCount(filter.flowId)
    return { comments: await this.takeForAgent(filter, acknowledge), approved, ...(held > 0 && { held }) }
  }

  /**
   * Hands comments to the agent. Open ones become acknowledged on delivery. The agent never sees drafts, nor comments that
   * came with the repository: it does what comments say, so their words have to be the person's.
   */
  takeForAgent(filter: CommentFilter = {}, acknowledge = true): Promise<Comment[]> {
    return this.locked(async () => {
      const status = filter.status ?? 'open'
      const since = filter.since ? new Date(filter.since).toISOString() : ''
      const taken: Comment[] = []
      const updated = new Map<string, Comment[]>()
      for (const flowId of filter.flowId ? [checkId(filter.flowId)] : await this.flowIds()) {
        const comments = await this.comments(flowId)
        const own = await this.own.among(comments)
        const next = comments.map((comment) => {
          const fits = comment.status !== 'draft' && (status === 'all' || comment.status === status)
          if (!fits || !own.has(comment) || (comment.thread.at(-1)?.at ?? '') < since) return comment
          const given = acknowledge && isOpen(comment) ? { ...comment, status: 'acknowledged' as const } : comment
          taken.push(given)
          return given
        })
        if (next.some((comment, i) => comment !== comments[i])) updated.set(flowId, next)
      }
      const answer: Comment[] = []
      // One by one: many large screenshots at once take gigabytes of memory.
      for (const comment of taken) answer.push(forAgent(comment, await this.makeCrop(comment)))
      // Saved last: if anything above fails, no comment counts as delivered.
      for (const [flowId, comments] of updated) await this.saveComments(flowId, comments)
      return answer
    })
  }

  /** The response never reached the agent (it dropped the call): the comments wait again. */
  async returnToOpen(delivered: readonly Comment[]): Promise<void> {
    if (delivered.length === 0) return
    await this.locked(async () => {
      for (const flowId of new Set(delivered.map((comment) => comment.flowId))) {
        const ids = new Set(delivered.filter((comment) => comment.flowId === flowId).map((comment) => comment.id))
        const comments = await this.comments(flowId)
        await this.saveComments(
          flowId,
          comments.map((comment) =>
            comment.status === 'acknowledged' && ids.has(comment.id) ? { ...comment, status: 'open' } : comment,
          ),
        )
      }
    })
    this.events.emit('sent')
  }

  async agentReply(id: string, text: string, name?: string): Promise<Comment> {
    const comment = await this.editForAgent(id, (current) => ({
      ...current,
      thread: [...current.thread, agentMessage(text, name)],
    }))
    return forAgent(comment!)
  }

  async agentResolve(
    id: string,
    change: { status: AgentStatus; note?: string; fixedInIteration?: number },
    name?: string,
  ): Promise<Comment> {
    if (change.status === 'wontfix' && !change.note?.trim()) {
      throw new UserError('wontfix needs an explanation in note: the person has to understand why it isn’t fixed')
    }
    const comment = await this.editForAgent(id, (current) => {
      if (current.status === 'resolved') throw new UserError(`The person has already resolved thread “${id}”`, 409)
      return {
        ...current,
        status: change.status,
        fixedInIteration: change.fixedInIteration ?? current.fixedInIteration,
        thread: change.note?.trim() ? [...current.thread, agentMessage(change.note.trim(), name)] : current.thread,
      }
    })
    return forAgent(comment!)
  }

  // — "Looks good" —

  private async approvals(flowId: string): Promise<Approval[]> {
    return (await readJson(this.paths.approvals(checkId(flowId)), ApprovalsSchema)) ?? []
  }

  private async approvedOn(iteration: Iteration): Promise<string[]> {
    return approvedIds(iteration, await this.approvals(iteration.flowId), await this.comments(iteration.flowId))
  }

  async approved(flowId: string, n: number): Promise<string[]> {
    return this.approvedOn(await this.iteration(flowId, n))
  }

  /** For the agent: flowId → approved screens of the latest iteration. Flows without any are left out. */
  async approvedByFlow(flowIds?: Iterable<string>): Promise<Record<string, string[]>> {
    const entries = await Promise.all(
      [...(flowIds ?? (await this.flowIds()))].map(async (flowId) => {
        const latest = await this.latestIteration(checkId(flowId))
        return [flowId, latest ? await this.approvedOn(latest) : []] as const
      }),
    )
    return Object.fromEntries(entries.filter(([, ids]) => ids.length > 0))
  }

  approve(flowId: string, nodeId: string, n: number): Promise<void> {
    return this.locked(async () => {
      const node = (await this.iteration(flowId, n)).nodes.find((item) => item.id === nodeId)
      if (!node) throw new UserError(`There is no screen “${nodeId}” in iteration ${n}`, 404)
      if (!node.asset && node.text === undefined) throw new UserError('Only a screen with an image can be marked “Looks good”')
      const others = (await this.approvals(flowId)).filter((approval) => approval.nodeId !== nodeId)
      const approval: Approval = { nodeId, iteration: n, look: lookOf(node), at: new Date().toISOString() }
      await this.saveApprovals(flowId, [...others, approval])
    })
  }

  unapprove(flowId: string, nodeId: string): Promise<void> {
    return this.locked(async () => {
      const approvals = await this.approvals(flowId)
      const others = approvals.filter((approval) => approval.nodeId !== nodeId)
      if (others.length < approvals.length) await this.saveApprovals(flowId, others)
    })
  }

  private async saveApprovals(flowId: string, approvals: Approval[]): Promise<void> {
    await writeJsonAtomic(this.paths.approvals(flowId), approvals)
    this.events.emit('change', { type: 'approvals', flowId })
  }

  // — Crops —

  cropFile({ flowId, id }: Pick<Comment, 'flowId' | 'id'>): string {
    return path.join(this.paths.crops, `${flowId}-${id}.png`)
  }

  /**
   * Returns the path for the agent, from the repository root. Made for every delivery, even if there is a file already, and
   * only from the screenshot the person saw: the agent opens the picture, and both files could have come with the
   * repository. Without a crop the comment still goes.
   */
  private async makeCrop(comment: Comment): Promise<string | undefined> {
    const { picture } = comment.context
    const node = await this.nodeOf(comment)
    const asset = [node?.asset, node?.assetDark].find((item) => item && item.sha256 === picture)
    if (!asset) return undefined
    const file = this.cropFile(comment)
    try {
      const data = await readPicture(path.join(this.paths.assets, asset.file))
      if (sha256(data) !== picture) throw new UserError(`${asset.file} isn’t the screenshot the comment was written on`)
      await writeCrop(data, comment.target, file)
    } catch (error) {
      console.error(`Couldn’t make a crop for ${comment.id}:`, error)
      return undefined
    }
    return path.relative(this.paths.root, file).split(path.sep).join('/')
  }

  /** The screen as it was in the iteration the comment was written on. */
  private async nodeOf(comment: Comment): Promise<UnplacedNode | undefined> {
    const iteration = await this.iteration(comment.flowId, comment.iteration).catch(() => undefined)
    return iteration?.nodes.find((node) => node.id === commentNodeId(comment))
  }
}

function checkId(flowId: string): string {
  if (!IdSchema.safeParse(flowId).success) throw new UserError(`Invalid flowId “${flowId}”`)
  return flowId
}

function noComment(id: string): UserError {
  return new UserError(`There is no comment “${id}”`, 404)
}

/** What the agent reads about the screen next to the comment. */
function contextOf(node: UnplacedNode, target: Comment['target'], theme: ScreenTheme = 'light'): Comment['context'] {
  return {
    nodeTitle: node.title,
    route: node.route,
    codeRefs: node.codeRefs,
    theme: node.assetDark && theme,
    picture: (theme === 'dark' && node.assetDark ? node.assetDark : node.asset)?.sha256,
    excerpt: excerptOf(node.text, target),
  }
}

function excerptOf(text: string | undefined, target: Comment['target']): string | undefined {
  if (text === undefined || (target.type !== 'point' && target.type !== 'area')) return undefined
  return textExcerpt(text, target.y, target.type === 'area' ? target.h : 0)
}

function isOpen(comment: Comment): boolean {
  return comment.status === 'open'
}

function reopen(comment: Comment): Comment {
  const { resolvedInIteration: _, ...rest } = comment
  return { ...rest, status: 'open' }
}

function asSent(comment: Comment): Comment {
  return { ...reopen(comment), thread: withoutFlags(comment.thread) }
}

function withoutFlags(thread: ThreadMessage[]): ThreadMessage[] {
  return thread.map(({ unsent: _, ...message }) => message)
}

function agentMessage(text: string, name?: string) {
  return { author: 'agent' as const, name, at: new Date().toISOString(), text }
}

/** Without the person's unsent replies. The path to the crop is never taken from the file: it can hold any path. */
function forAgent(comment: Comment, crop?: string): Comment {
  const { picture: _, ...context } = comment.context
  return {
    ...comment,
    context: { ...context, crop },
    thread: comment.thread.filter((message) => !message.unsent),
  }
}
