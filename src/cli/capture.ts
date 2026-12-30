import { readFile } from 'node:fs/promises'
import path from 'node:path'
import type { Browser } from 'playwright'
import { z } from 'zod'
import { parseAction } from '../adapters/actions.js'
import { launchBrowser } from '../adapters/browser.js'
import { loadLogin } from '../adapters/login.js'
import type { CaptureResult } from '../adapters/types.js'
import { captureIn, darkFile, type WebCaptureOptions } from '../adapters/web.js'
import { UserError } from '../server/errors.js'
import { projectPaths, type ProjectPaths } from '../server/project.js'
import { IdSchema, type Config, type ThemeStore } from '../shared/schema.js'

/** This many pages are open at once: with more, a local app slows down by more than we save. */
const PARALLEL = 4

/** How to capture a screen. The command's flags and the screens in a --list file share these fields. */
const ShotSchema = z.strictObject({
  node: IdSchema,
  url: z.string().min(1),
  viewport: z.string().regex(/^[1-9]\d*x[1-9]\d*$/, 'width and height joined with x, for example 390x844').optional(),
  theme: z.enum(['light', 'dark', 'both'], 'light, dark or both').optional(),
  /** Where the app keeps its theme: localStorage:KEY=LIGHT,DARK. */
  themeStore: z.string().optional(),
  locale: z.string().optional(),
  selector: z.string().optional(),
  waitFor: z.string().optional(),
  delay: z.number().int().positive().optional(),
  fullPage: z.boolean().optional(),
  fixture: z.boolean().optional(),
  do: z.array(z.string()).optional(),
  hotspots: z.array(z.string().min(1)).optional(),
  login: z.boolean().optional(),
})
export type Shot = z.infer<typeof ShotSchema>

export interface ShotResult {
  image: CaptureResult
  imageDark?: CaptureResult
  warnings: string[]
}

interface BatchResult {
  /** Node fields for publish_flow: only kind and title are left to add. */
  nodes: { id: string; image: { path: string }; imageDark?: { path: string } }[]
  failed: { id: string; error: string }[]
  /** Screen id → element → x, y, w, h in %. Goes into edges[].hotspot, so it's kept apart from the nodes. */
  hotspots?: Record<string, Record<string, number[]>>
}

type Report = (id: string, warning: string) => void

export async function captureShot(browser: Browser, shot: Shot, root: string, config: Config): Promise<ShotResult> {
  const paths = projectPaths(root)
  const options = await webOptions(shot, paths, config)
  if (shot.theme !== 'both') {
    const image = await captureIn(browser, { ...options, theme: shot.theme })
    return { image, warnings: image.warnings }
  }
  const image = await captureIn(browser, { ...options, theme: 'light' })
  const imageDark = await captureIn(browser, { ...options, theme: 'dark', outFile: darkFile(options.outFile) })
  const warnings = [...new Set([...image.warnings, ...imageDark.warnings])]
  if ((await readFile(image.path)).equals(await readFile(imageDark.path))) warnings.push(sameThemes(options.themeStore))
  return { image, imageDark, warnings }
}

/** Captures a list in one browser. If one screen breaks, the rest are still captured. */
export async function captureList(shots: readonly Shot[], root: string, config: Config, report: Report): Promise<BatchResult> {
  const browser = await launchBrowser()
  const results = new Map<string, BatchResult['nodes'][number] | string>()
  const hotspots: NonNullable<BatchResult['hotspots']> = {}
  const relative = ({ path: file }: CaptureResult) => ({ path: path.relative(root, file) })
  try {
    const queue = [...shots]
    const work = async () => {
      for (let shot = queue.shift(); shot; shot = queue.shift()) {
        try {
          const { image, imageDark, warnings } = await captureShot(browser, shot, root, config)
          for (const warning of warnings) report(shot.node, warning)
          if (image.hotspots) hotspots[shot.node] = image.hotspots
          results.set(shot.node, {
            id: shot.node,
            image: relative(image),
            ...(imageDark && { imageDark: relative(imageDark) }),
          })
        } catch (error) {
          results.set(shot.node, error instanceof Error ? error.message.split('\n')[0]! : String(error))
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(PARALLEL, shots.length) }, work))
  } finally {
    await browser.close()
  }
  const batch: BatchResult = { nodes: [], failed: [], ...(Object.keys(hotspots).length > 0 && { hotspots }) }
  for (const { node } of shots) {
    const result = results.get(node)!
    if (typeof result === 'string') batch.failed.push({ id: node, error: result })
    else batch.nodes.push(result)
  }
  return batch
}

/** Screens from a file. What a screen lacks comes from the flags; an address may be a path on the shared address. */
export async function readShots(file: string, defaults: Partial<Shot>, baseUrl?: string): Promise<Shot[]> {
  const text = await readFile(file, 'utf8').catch(() => {
    throw new UserError(`File ${file} not found`)
  })
  let list: unknown
  try {
    list = JSON.parse(text)
  } catch {
    throw new UserError(`${file} isn’t valid JSON`)
  }
  if (!Array.isArray(list) || list.length === 0) {
    throw new UserError(`${file}: expected an array of screens, for example [{ "node": "welcome", "url": "http://localhost:3000/welcome" }]`)
  }
  const shots = list.map((item: unknown, i) => {
    const shot = checkShot({ ...defaults, ...(typeof item === 'object' ? item : undefined) }, `${file}, screen ${i + 1}`)
    if (!URL.canParse(shot.url, baseUrl)) {
      throw new UserError(`${file}, screen “${shot.node}”: ${shot.url} isn’t a full address. Put the shared address before --list`)
    }
    return { ...shot, url: new URL(shot.url, baseUrl).href }
  })
  const twice = shots.find((shot, i) => shots.findIndex(({ node }) => node === shot.node) !== i)
  if (twice) throw new UserError(`${file}: screen “${twice.node}” is listed twice, the second screenshot would overwrite the first`)
  return shots
}

export function checkShot(value: unknown, where: string): Shot {
  const parsed = ShotSchema.safeParse(value)
  if (parsed.success) {
    // A typo in an action or a theme shows up right away, not after five captured screens.
    parsed.data.do?.forEach(parseAction)
    if (parsed.data.themeStore !== undefined) parseThemeStore(parsed.data.themeStore)
    return parsed.data
  }
  const issue = parsed.error.issues[0]!
  throw new UserError(`${where}: ${[issue.path.join('.'), issue.message].filter(Boolean).join(' — ')}`)
}

export function parseThemeStore(text: string): ThemeStore {
  const match = /^(localStorage|cookie):([^=]+)(?:=([^,]+),([^,]+))?$/.exec(text)
  if (!match) {
    throw new UserError(
      `Can’t tell where the theme is kept: “${text}”. Use localStorage:KEY=LIGHT,DARK or cookie:KEY=LIGHT,DARK. For more complex values, use capture.theme in .flowpin/config.json`,
    )
  }
  const [, place, key, light = 'light', dark = 'dark'] = match
  return { in: place as ThemeStore['in'], key: key!, light, dark }
}

async function webOptions(shot: Shot, paths: ProjectPaths, config: Config): Promise<WebCaptureOptions> {
  const [width, height] = (shot.viewport ?? config.capture.viewport).split('x').map(Number)
  return {
    url: shot.url,
    root: paths.root,
    outFile: path.join(paths.captures, `${shot.node}.png`),
    viewport: { width: width!, height: height! },
    themeStore: shot.themeStore === undefined ? config.capture.theme : parseThemeStore(shot.themeStore),
    locale: shot.locale,
    selector: shot.selector,
    waitFor: shot.waitFor,
    delayMs: shot.delay,
    fullPage: shot.fullPage,
    fixture: shot.fixture,
    actions: shot.do?.map(parseAction),
    hotspots: shot.hotspots,
    login: shot.login === false ? false : await loadLogin(paths, shot.url),
  }
}

function sameThemes(store: ThemeStore | undefined): string {
  const start = 'the light and dark screenshots are identical'
  return store
    ? `${start}, although the theme is set in ${store.in} “${store.key}”: check the key and the values. No dark theme? Pass only image`
    : `${start}: the app probably keeps the theme itself. Find where and pass it: --theme-store localStorage:theme=light,dark. No dark theme? Pass only image`
}
