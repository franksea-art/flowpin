import path from 'node:path'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { z } from 'zod'
import { AgentClient, MAX_CALL_SEC } from '../server/client.js'
import { readPicture } from '../server/files.js'
import { heldNote } from '../server/own.js'
import { AgentStatusSchema, FlowInputSchema, StatusFilterSchema, type Comment } from '../shared/schema.js'

/**
 * By default Codex cuts a tool off after 60 s, and Claude Code moves a call to the background after 2 minutes.
 * 50 s works for everyone. init writes a longer wait where it also raises the client's limit.
 */
export const DEFAULT_WAIT_SEC = 50

const MAX_CROPS_IN_REPLY = 8

const INSTRUCTIONS = `Flowpin is a canvas in the browser where the person sees your whole flow and leaves comments on its screens.
The loop: publish_flow → wait for feedback → code changes → resolve_comment for every comment → new screenshots → publish_flow with the same flowId.
To wait in Claude Code, run flowpin wait in the background and end your turn: it finishes when the person sends comments and wakes you up. In other clients call wait_for_comments; if the answer is empty, call it again.
The line pending_comments: N at the end of an answer is the number of sent comments you haven’t picked up yet. If N > 0, call get_comments.
approved lists the screens the person marked “Looks good”: leave them as they are unless a comment asks for a change.
Only the person can resolve a thread (resolved).`

const WAIT_BY_TOOL = 'Call wait_for_comments to get the person’s feedback'
/** The turn is over, no tokens are spent, and the person doesn't have to go to the chat: the end of a background command wakes Claude Code. */
const WAIT_IN_BACKGROUND =
  'Run flowpin wait with the Bash tool, run_in_background: true and timeout: 7200000, and end your turn. ' +
  'When the person sends comments, the command finishes and wakes you up. No background commands? Call wait_for_comments'

export interface McpOptions {
  root: string
  waitLimitSec: number
}

export async function runMcp(options: McpOptions): Promise<void> {
  // The agent closed while waiting for feedback: a hanging call would take the comments nowhere.
  process.stdin.once('close', () => process.exit(0))
  const waitLimitSec = Math.min(options.waitLimitSec, MAX_CALL_SEC)
  await createMcpServer({ ...options, waitLimitSec }).connect(new StdioServerTransport())
}

export function createMcpServer(options: McpOptions): McpServer {
  const client = new AgentClient(options.root)
  const server = new McpServer({ name: 'flowpin', version: '0.1.0' }, { instructions: INSTRUCTIONS })
  const clientName = () => displayName(server.server.getClientVersion())
  const local = { openWorldHint: false, destructiveHint: false }

  server.registerTool(
    'publish_flow',
    {
      title: 'Publish a flow',
      description:
        'Publishes the whole flow you know about to the canvas: screens, transitions, branches. Publishing again with the same flowId creates a new iteration. ' +
        'No coordinates needed: the server computes the layout, sizes and hashes. Put errors and side paths into branches under the screen they start from. ' +
        'approvalLost in the answer: screens the person had marked “Looks good” that are now different or gone. If you didn’t mean to change them, check why.',
      inputSchema: FlowInputSchema.shape,
      annotations: local,
    },
    (flow) =>
      respond(async () => {
        const { pending, ...result } = await client.publish(flow, clientName())
        return { pending, result: { ...result, next: clientName() === 'Claude Code' ? WAIT_IN_BACKGROUND : WAIT_BY_TOOL } }
      }),
  )

  server.registerTool(
    'get_comments',
    {
      title: 'Pick up comments',
      description:
        'Returns the person’s comments right away, without waiting. By default the new ones (open); returned comments become acknowledged. ' +
        'status acknowledged gives the ones handed over earlier: not answered yet, or waiting for the person’s answer to you. ' +
        'context.crop is the path to a crop of the screen with a circle or a frame: open it to see where the person pointed. ' +
        'approved lists the screens the person marked “Looks good”, by flow.',
      inputSchema: {
        flowId: z.string().optional(),
        status: StatusFilterSchema.optional(),
        since: z.iso.datetime({ offset: true }).optional().describe('Only threads with messages after this time, ISO 8601'),
        includeCrops: z.boolean().optional().describe('Attach the crops as images right in the answer'),
      },
      annotations: local,
    },
    ({ includeCrops, ...filter }) =>
      respond(async () => {
        const { comments, approved, held, pending } = await client.comments(filter)
        return {
          pending,
          result: { comments, approved, ...(held && { note: heldNote(held) }) },
          images: includeCrops ? await readCrops(options.root, comments) : [],
        }
      }),
  )

  server.registerTool(
    'wait_for_comments',
    {
      title: 'Wait for comments',
      description:
        `Holds the call until the person clicks “Send to agent”, then returns the comments. If nothing arrives within ${options.waitLimitSec} s, ` +
        'returns an empty list: call it again. Meanwhile the canvas shows that you are waiting for feedback.',
      inputSchema: {
        flowId: z.string().optional(),
        timeoutSec: z
          .number()
          .min(1)
          .optional()
          .describe(`How long to wait. The default and the maximum is ${options.waitLimitSec}: your client doesn’t hold a call longer`),
      },
      annotations: local,
    },
    ({ flowId, timeoutSec }, { signal }) =>
      respond(async () => {
        const wait = Math.min(timeoutSec ?? options.waitLimitSec, options.waitLimitSec)
        const { comments, approved, pending } = await client.wait(flowId, wait, signal)
        const next =
          comments.length > 0
            ? 'change: fix the code; question: answer it. Call resolve_comment for each one, then publish a new iteration'
            : 'No comments yet. Call wait_for_comments again'
        return { pending, result: { comments, approved, next } }
      }),
  )

  server.registerTool(
    'reply_comment',
    {
      title: 'Reply in a thread',
      description: 'Writes a reply to the thread without changing its status. For clarifying questions to the person.',
      inputSchema: { commentId: z.string(), text: z.string().min(1) },
      annotations: local,
    },
    ({ commentId, text }) =>
      respond(async () => {
        const { comment, pending } = await client.reply(commentId, text, clientName())
        return { pending, result: { comment } }
      }),
  )

  server.registerTool(
    'resolve_comment',
    {
      title: 'Mark a comment',
      description:
        'addressed: fixed, or the question is answered; wontfix: you won’t do it, an explanation in note is required. ' +
        'note goes to the thread as your reply. Only the person can resolve a thread.',
      inputSchema: {
        commentId: z.string(),
        status: AgentStatusSchema,
        note: z.string().optional().describe('What was done, or why not. For a question, the answer itself'),
        fixedInIteration: z.number().int().positive().optional(),
      },
      annotations: { ...local, idempotentHint: true },
    },
    ({ commentId, ...change }) =>
      respond(async () => {
        const { comment, pending } = await client.resolve(commentId, change, clientName())
        return { pending, result: { comment } }
      }),
  )

  server.registerTool(
    'list_flows',
    {
      title: 'List flows',
      description: 'All flows of the project, their iterations and the number of new comments.',
      annotations: { ...local, readOnlyHint: true },
    },
    () =>
      respond(async () => {
        const { flows, pending } = await client.flows()
        return {
          pending,
          result: {
            flows: flows.map(({ flowId, title, iterations, openComments, activeComments, updatedAt }) => ({
              flowId,
              title,
              iterations,
              openComments,
              activeComments,
              updatedAt,
            })),
          },
        }
      }),
  )

  /** Every answer, errors included, ends with a pending_comments line. */
  async function respond(
    work: () => Promise<{ result: unknown; pending: number; images?: CallToolResult['content'] }>,
  ): Promise<CallToolResult> {
    try {
      const { result, pending, images = [] } = await work()
      const text = `${JSON.stringify(result, null, 2)}\n\npending_comments: ${pending}`
      return { content: [...images, { type: 'text', text }] }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      const pending = await client.flows().then(
        (value) => value.pending,
        () => 'unknown, the server isn’t responding',
      )
      return { isError: true, content: [{ type: 'text', text: `Error: ${message}\n\npending_comments: ${pending}` }] }
    }
  }

  return server
}

function displayName(info: { name: string; title?: string } | undefined): string {
  if (!info) return 'Agent'
  if (/claude/i.test(info.name)) return 'Claude Code'
  if (/codex/i.test(info.name)) return 'Codex'
  return info.title ?? info.name
}

async function readCrops(root: string, comments: Comment[]): Promise<CallToolResult['content']> {
  const withCrops = comments.filter((comment) => comment.context.crop).slice(0, MAX_CROPS_IN_REPLY)
  const blocks = await Promise.all(
    withCrops.map(async (comment): Promise<CallToolResult['content']> => {
      const data = await readPicture(path.join(root, comment.context.crop!)).catch(() => undefined)
      if (!data) return []
      return [
        { type: 'text', text: `Crop for ${comment.id}:` },
        { type: 'image', data: data.toString('base64'), mimeType: 'image/png' },
      ]
    }),
  )
  return blocks.flat()
}
