import { z } from 'zod'
import { TEXT_LIMIT } from './api.js'

/** Ids end up in folder names and URLs, so the character set is limited. */
export const IdSchema = z
  .string()
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/, 'id: Latin letters, digits, “-”, “_” and “.”, up to 64 characters, starts with a letter or a digit')

const Percent = z.number().min(0).max(100)

export const PlatformSchema = z.enum(['mobile', 'web', 'desktop', 'terminal'])
export const NodeKindSchema = z.enum(['screen', 'decision', 'note', 'external'])
export const NodeStateSchema = z.enum(['default', 'loading', 'empty', 'error', 'success'])
/** The theme a screen was captured in. Light is the node's main image, dark is an optional second one. */
export const ScreenThemeSchema = z.enum(['light', 'dark'])

const pictureFields = {
  path: z.string().min(1).optional().describe('Path to a PNG, JPEG or WebP file: absolute or relative to the repository root'),
  base64: z.string().min(1).optional().describe('The image in base64, a data:image/… prefix is allowed'),
}

export const ImageInputSchema = z
  .object({
    ...pictureFields,
    text: z.string().min(1).max(200_000).optional().describe('A text screenshot of a terminal'),
  })
  .refine((v) => [v.path, v.base64, v.text].filter((x) => x !== undefined).length === 1, {
    message: 'image: pass exactly one of path, base64, text',
  })

export const DarkImageInputSchema = z
  .object(pictureFields)
  .refine((v) => [v.path, v.base64].filter((x) => x !== undefined).length === 1, {
    message: 'imageDark: pass exactly one of path, base64',
  })

/** Where a screenshot came from: written by the capture adapter, shown by the canvas in the screen details. */
export const CaptureMetaSchema = z.object({
  adapter: z.string(),
  target: z.string().optional(),
  device: z.string().optional(),
  theme: z.string().optional(),
  locale: z.string().optional(),
  commit: z.string().optional(),
  capturedAt: z.string().optional(),
  fixture: z.boolean().optional(),
})

const nodeFields = {
  id: IdSchema.describe('Stable screen id: keep it the same between iterations, comments are attached to it'),
  kind: NodeKindSchema,
  title: z.string().min(1).max(200),
  description: z.string().max(2000).optional().describe('A note about the node; for kind "note", the text itself'),
  state: NodeStateSchema.optional(),
  route: z.string().max(500).optional(),
  codeRefs: z.array(z.string().max(500)).max(50).optional().describe('Files that render the screen'),
}

export const FlowNodeInputSchema = z
  .object({
    ...nodeFields,
    image: ImageInputSchema.optional(),
    imageDark: DarkImageInputSchema.optional().describe(
      'The same screen in the dark theme; image is then the light one. Same size: both share their pins. Only one theme? Pass just image',
    ),
    capture: CaptureMetaSchema.optional(),
    captureDark: CaptureMetaSchema.optional(),
  })
  .superRefine((node, ctx) => {
    if (node.kind === 'screen' && !node.image) {
      ctx.addIssue({
        code: 'custom',
        path: ['image'],
        message: `Screen “${node.id}” needs an image. If it isn’t captured yet, use kind: "note"`,
      })
    }
    if (node.imageDark && (!node.image || node.image.text !== undefined)) {
      ctx.addIssue({
        code: 'custom',
        path: ['imageDark'],
        message: `Screen “${node.id}”: imageDark is the second picture next to image. Captured only in the dark theme? Pass it as image`,
      })
    }
  })

export const FlowEdgeSchema = z.object({
  id: IdSchema,
  from: IdSchema,
  to: IdSchema,
  label: z.string().max(200).optional().describe('The action that leads to the next screen: “Tapped Continue”'),
  tone: z.enum(['neutral', 'error']).optional(),
  // Not z.tuple: because of it Codex silently drops the whole publish_flow tool.
  hotspot: z
    .array(Percent)
    .length(4)
    .optional()
    .describe('What the user of the app presses to get to the next screen: its area on the source screen, in %: x, y, w, h. In Play the person clicks it. Measure it with flowpin capture --hotspot, don’t guess'),
})

export const FlowBranchSchema = z.object({
  id: IdSchema,
  from: IdSchema.describe('The node the branch hangs under'),
  title: z.string().min(1).max(200),
  nodes: z.array(IdSchema).min(1),
})

export const FlowSourceSchema = z.object({
  repo: z.string().optional(),
  branch: z.string().optional(),
  commit: z.string().optional(),
})

/** What the agent passes to publish_flow. */
export const FlowInputSchema = z.object({
  flowId: IdSchema.describe('Stable flow id. Publishing again with the same id creates a new iteration'),
  title: z.string().min(1).max(200),
  platform: PlatformSchema.default('web'),
  source: FlowSourceSchema.optional(),
  summary: z.string().max(4000).optional().describe('What changed in this iteration'),
  nodes: z.array(FlowNodeInputSchema).min(1).max(300),
  edges: z.array(FlowEdgeSchema).max(1000).default([]),
  branches: z
    .array(FlowBranchSchema)
    .max(100)
    .default([])
    .describe('Branches and errors under a screen of the main path. Nodes outside branches form the main path'),
})

/** The name of a stored image: its hash. */
export const AssetFileSchema = z.string().regex(/^[a-f0-9]{64}\.(png|jpg|webp)$/)

export const AssetSchema = z.object({
  file: AssetFileSchema,
  sha256: z.string(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
})

export const NodeChangeSchema = z.enum(['new', 'changed', 'same'])

/** A node inside a saved iteration: the image is copied, sizes and coordinates are computed. */
export const PlacedNodeSchema = z.object({
  ...nodeFields,
  asset: AssetSchema.optional(),
  /** The dark version of the same screen. Same proportions as asset, so pins land in the same place on both. */
  assetDark: AssetSchema.optional(),
  text: z.string().optional(),
  capture: CaptureMetaSchema.optional(),
  captureDark: CaptureMetaSchema.optional(),
  branchId: z.string().optional(),
  change: NodeChangeSchema,
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
})

/** A branch frame: the title on top, the nodes below it. */
export const PlacedBranchSchema = FlowBranchSchema.extend({
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
})

export const IterationSchema = z.object({
  flowId: IdSchema,
  title: z.string(),
  platform: PlatformSchema,
  source: FlowSourceSchema.optional(),
  summary: z.string().optional(),
  iteration: z.number().int().positive(),
  publishedAt: z.string(),
  publishedBy: z.string().optional(),
  nodes: z.array(PlacedNodeSchema),
  edges: z.array(FlowEdgeSchema),
  branches: z.array(PlacedBranchSchema),
  removed: z.array(z.object({ id: z.string(), title: z.string(), kind: NodeKindSchema })),
})

export const FlowMetaSchema = z.object({
  flowId: IdSchema,
  title: z.string(),
  platform: PlatformSchema,
  latestIteration: z.number().int().positive(),
  createdAt: z.string(),
  updatedAt: z.string(),
})

export const CommentKindSchema = z.enum(['change', 'question'])
export const CommentStatusSchema = z.enum(['draft', 'open', 'acknowledged', 'addressed', 'wontfix', 'resolved'])
/** What the agent can ask for: it doesn't know about drafts. */
export const StatusFilterSchema = z.enum([...CommentStatusSchema.exclude(['draft']).options, 'all'])
/** What the agent can set. */
export const AgentStatusSchema = z.enum(['addressed', 'wontfix'])

/** edge and flow are in the spec, but can't be created yet: see NewCommentSchema. */
export const CommentTargetSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('point'), nodeId: IdSchema, x: Percent, y: Percent }),
  z.object({ type: z.literal('area'), nodeId: IdSchema, x: Percent, y: Percent, w: Percent, h: Percent }),
  z.object({ type: z.literal('node'), nodeId: IdSchema }),
  z.object({ type: z.literal('edge'), edgeId: IdSchema, from: IdSchema, to: IdSchema }),
  z.object({ type: z.literal('flow') }),
])

export const ThreadMessageSchema = z.object({
  author: z.enum(['human', 'agent']),
  name: z.string().optional(),
  /** Checked: the canvas shows a date here, so any other text would go to the agent unseen. */
  at: z.iso.datetime(),
  text: z.string(),
  /** The person's reply that hasn't gone to the agent yet: it leaves with the next batch. */
  unsent: z.boolean().optional(),
})

export const CommentSchema = z.object({
  /** Not longer: this file can come from someone else, and a huge number stops being a number. */
  id: z.string().regex(/^c_\d{1,9}$/),
  flowId: IdSchema,
  iteration: z.number().int().positive(),
  target: CommentTargetSchema,
  kind: CommentKindSchema,
  status: CommentStatusSchema,
  thread: z.array(ThreadMessageSchema).min(1),
  context: z.object({
    nodeTitle: z.string().optional(),
    route: z.string().optional(),
    codeRefs: z.array(z.string()).optional(),
    /** Which version of the screen the pin is on. Present only when the screen has both. */
    theme: ScreenThemeSchema.optional(),
    /** sha256 of the screenshot the person was looking at: the crop is made only from it. */
    picture: z.string().optional(),
    /** Only in the answer to the agent, not in the file. */
    crop: z.string().optional(),
    /** For text screens instead of a crop: the lines around the pin. */
    excerpt: z.string().optional(),
  }),
  fixedInIteration: z.number().int().positive().optional(),
  resolvedInIteration: z.number().int().positive().optional(),
})

/** The canvas rounds percentages, so the far edge may end up a hair past 100. */
const EDGE = 100.01
const Side = Percent.gt(0)

export const NewCommentSchema = z.object({
  iteration: z.number().int().positive(),
  target: z.discriminatedUnion('type', [
    z.object({ type: z.literal('point'), nodeId: IdSchema, x: Percent, y: Percent }),
    z
      .object({ type: z.literal('area'), nodeId: IdSchema, x: Percent, y: Percent, w: Side, h: Side })
      .refine(({ x, y, w, h }) => x + w <= EDGE && y + h <= EDGE, 'the area sticks out of the image'),
    z.object({ type: z.literal('node'), nodeId: IdSchema }),
  ]),
  kind: CommentKindSchema.default('change'),
  text: z.string().trim().min(1).max(TEXT_LIMIT),
  /** Which version of the screen the person was looking at while writing. */
  theme: ScreenThemeSchema.optional(),
})

/** The person's "Looks good" on a screen. It holds while the screen looks the same: see approvals.ts on the server. */
export const ApprovalSchema = z.object({
  nodeId: IdSchema,
  iteration: z.number().int().positive(),
  /** Hash of what the person saw. */
  look: z.string(),
  at: z.string(),
})

export const SendModeSchema = z.enum(['batch', 'instant'])

/** Where the app itself keeps the chosen theme. Such apps ignore the system theme. */
export const ThemeStoreSchema = z.object({
  in: z.enum(['localStorage', 'cookie']),
  key: z.string().min(1),
  light: z.string().default('light'),
  dark: z.string().default('dark'),
})

export const ConfigSchema = z.object({
  port: z.number().int().min(1).max(65535).default(4848),
  sendMode: SendModeSchema.default('batch'),
  openOnPublish: z.boolean().default(true),
  capture: z
    .object({
      viewport: z.string().regex(/^\d+x\d+$/).default('1440x900'),
      theme: ThemeStoreSchema.optional(),
    })
    .prefault({}),
})

export type Platform = z.infer<typeof PlatformSchema>
export type NodeKind = z.infer<typeof NodeKindSchema>
export type NodeState = z.infer<typeof NodeStateSchema>
export type ScreenTheme = z.infer<typeof ScreenThemeSchema>
export type ImageInput = z.infer<typeof ImageInputSchema>
export type CaptureMeta = z.infer<typeof CaptureMetaSchema>
export type FlowEdge = z.infer<typeof FlowEdgeSchema>
export type FlowBranch = z.infer<typeof FlowBranchSchema>
export type FlowInput = z.infer<typeof FlowInputSchema>
export type Asset = z.infer<typeof AssetSchema>
export type PlacedNode = z.infer<typeof PlacedNodeSchema>
export type PlacedBranch = z.infer<typeof PlacedBranchSchema>
export type Iteration = z.infer<typeof IterationSchema>
export type FlowMeta = z.infer<typeof FlowMetaSchema>
export type CommentKind = z.infer<typeof CommentKindSchema>
export type CommentStatus = z.infer<typeof CommentStatusSchema>
export type StatusFilter = z.infer<typeof StatusFilterSchema>
export type AgentStatus = z.infer<typeof AgentStatusSchema>
export type CommentTarget = z.infer<typeof CommentTargetSchema>
export type ThreadMessage = z.infer<typeof ThreadMessageSchema>
export type Comment = z.infer<typeof CommentSchema>
export type NewComment = z.infer<typeof NewCommentSchema>
export type Approval = z.infer<typeof ApprovalSchema>
export type SendMode = z.infer<typeof SendModeSchema>
export type ThemeStore = z.infer<typeof ThemeStoreSchema>
export type Config = z.infer<typeof ConfigSchema>
