import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { SHARED_FLOW_ID, type SharedFlow } from '../shared/api.js'
import { commentsOnIteration } from '../shared/pins.js'
import { ConfigSchema, type CaptureMeta, type Comment, type Iteration, type PlacedNode } from '../shared/schema.js'
import { publicRoute } from './addresses.js'
import { UserError } from './errors.js'
import { readPicture } from './files.js'
import type { Store } from './store.js'

/** The canvas built into a single file: web/vite.share.config.ts. */
const TEMPLATE = fileURLToPath(new URL('../share/index.html', import.meta.url))
const MIME: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' }

export interface ShareOptions {
  /** Together with pins and threads. Drafts and unsent replies never get into the file. */
  comments: boolean
}

/** One iteration of a flow as a single HTML file: opens with a double click, no server, no outside requests. */
export async function sharePage(store: Store, flowId: string, n: number, options: ShareOptions): Promise<string> {
  const shared = await sharedFlow(store, flowId, n, options)
  const template = await readFile(TEMPLATE, 'utf8').catch(() => {
    throw new UserError('The share build is missing. In the flowpin folder, run: npm run build', 500)
  })
  return fillTemplate(template, shared)
}

export async function sharedFlow(store: Store, flowId: string, n: number, options: ShareOptions): Promise<SharedFlow> {
  const iteration = await store.iteration(flowId, n)
  const flow = (await store.listFlows()).find((item) => item.flowId === flowId)
  if (!flow) throw new UserError(`There is no flow “${flowId}”`, 404)
  const comments = options.comments ? publicComments(await store.comments(flowId), iteration) : []

  return {
    state: {
      project: { name: iteration.title, root: '' },
      config: ConfigSchema.parse({}),
      agentWaiting: false,
      flows: [
        {
          ...flow,
          title: iteration.title,
          latestIteration: n,
          iterations: [n],
          openComments: 0,
          activeComments: comments.filter((comment) => comment.status !== 'resolved').length,
        },
      ],
    },
    iteration: publicIteration(iteration),
    comments,
    // Whose screens are approved is part of the review, like comments: without them it isn't in the file either.
    approved: options.comments ? await store.approved(flowId, n) : [],
    images: await images(store, iteration),
  }
}

export function fillTemplate(template: string, shared: SharedFlow): string {
  // A function, not a string: the data may contain $& and other replacement patterns.
  return template
    .replace(/<title>.*?<\/title>/, () => `<title>${escapeHtml(shared.iteration.title)}</title>`)
    .replace('</head>', () => `<script type="application/json" id="${SHARED_FLOW_ID}">${embedJson(shared)}</script></head>`)
}

/** The file goes to other people: no code paths, repository, localhost addresses or commits. */
function publicIteration({ source: _, publishedBy: __, ...iteration }: Iteration): Iteration {
  return { ...iteration, nodes: iteration.nodes.map(publicNode) }
}

function publicNode({ codeRefs: _, route, capture, captureDark, ...node }: PlacedNode): PlacedNode {
  return {
    ...node,
    route: publicRoute(route),
    capture: publicCapture(capture),
    captureDark: publicCapture(captureDark),
  }
}

function publicCapture(capture: CaptureMeta | undefined): CaptureMeta | undefined {
  if (!capture) return undefined
  const { target: _, commit: __, ...rest } = capture
  return rest
}

function publicComments(comments: Comment[], iteration: Iteration): Comment[] {
  const { placed, lost } = commentsOnIteration(
    comments.filter((comment) => comment.status !== 'draft'),
    iteration,
  )
  return [...placed, ...lost].map((comment) => ({
    ...comment,
    thread: comment.thread.filter((message) => !message.unsent).map(({ name: _, ...message }) => message),
    context: { nodeTitle: comment.context.nodeTitle, theme: comment.context.theme },
  }))
}

async function images(store: Store, iteration: Iteration): Promise<Record<string, string>> {
  const files = new Set(
    iteration.nodes.flatMap((node) => [node.asset?.file, node.assetDark?.file]).filter((file) => file !== undefined),
  )
  const entries = await Promise.all(
    [...files].map(async (file) => {
      const data = await readPicture(path.join(store.paths.assets, file)).catch(() => undefined)
      // Images aren't committed, so after cloning a repository they may be missing. The canvas shows a placeholder.
      return data && ([file, `data:${MIME[path.extname(file)]};base64,${data.toString('base64')}`] as const)
    }),
  )
  return Object.fromEntries(entries.filter((entry) => entry !== undefined))
}

/** "<" is escaped so that text from the flow can't close the script tag. */
function embedJson(value: unknown): string {
  return JSON.stringify(value).replaceAll('<', '\\u003c')
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`)
}
