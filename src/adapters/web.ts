import { execFileSync } from 'node:child_process'
import path from 'node:path'
import type { Browser, Locator, Page } from 'playwright'
import sharp from 'sharp'
import { withoutSecrets } from '../server/addresses.js'
import { UserError } from '../server/errors.js'
import { refuseLinks, writeFileAtomic, writeJsonAtomic } from '../server/files.js'
import type { CaptureMeta, ScreenTheme, ThemeStore } from '../shared/schema.js'
import { runActions, type Action } from './actions.js'
import { browserState, type LoginState } from './login.js'
import type { CaptureResult } from './types.js'

export interface WebCaptureOptions {
  url: string
  /** Where to put the screenshot: an absolute path to a .png. */
  outFile: string
  root: string
  viewport: { width: number; height: number }
  theme?: ScreenTheme
  /** The app keeps the theme itself: set it there before the page loads. */
  themeStore?: ThemeStore
  locale?: string
  /** Capture only this element. */
  selector?: string
  /** Wait for this element to appear. */
  waitFor?: string
  delayMs?: number
  fullPage?: boolean
  fixture?: boolean
  /** What to click and type before the screenshot, in order. */
  actions?: readonly Action[]
  /** Elements to find on the screenshot: what the user presses to leave this screen. */
  hotspots?: readonly string[]
  /** The saved sign-in for this address. false: capture without it, so a sign-in page is expected. */
  login?: LoginState | false
  /** How long to wait for the page, the element and each action. */
  timeoutMs?: number
}

/** Screenshots are twice as dense as the page. */
const DENSITY = 2
const TIMEOUT = 30_000
const ACTION_TIMEOUT = 10_000
const PHONE_WIDTH = 500
const LOGIN_PATH = /(^|[/_-])(log-?in|sign-?in|sign-?up|register|auth|sso|password)([/_-]|$)/i

/** Where the dark version goes. A screen id can't contain "@", so it never overwrites another screenshot. */
export function darkFile(file: string): string {
  const { dir, name, ext } = path.parse(file)
  return path.join(dir, `${name}@dark${ext}`)
}

/** Captures a page of a running app. Every screenshot gets a clean window, so they don't affect each other. */
export async function captureIn(browser: Browser, options: WebCaptureOptions): Promise<CaptureResult> {
  const theme = options.theme ?? 'light'
  const timeout = options.timeoutMs ?? TIMEOUT
  const isPhone = options.viewport.width <= PHONE_WIDTH
  const warnings: string[] = []
  let boxes: Map<string, Box | undefined>
  let picture: Buffer
  const context = await browser.newContext({
    viewport: options.viewport,
    deviceScaleFactor: DENSITY,
    isMobile: isPhone,
    hasTouch: isPhone,
    colorScheme: theme,
    locale: options.locale,
    storageState: browserState(withoutTheme(options)),
  })
  try {
    const { themeStore } = options
    const { origin } = new URL(options.url)
    if (themeStore?.in === 'cookie') {
      await context.addCookies([{ name: themeStore.key, value: themeStore[theme], url: origin }])
    } else if (themeStore) {
      const [key, value] = [themeStore.key, themeStore[theme]].map((text) => JSON.stringify(text))
      await context.addInitScript(`if (location.origin === ${JSON.stringify(origin)}) localStorage.setItem(${key}, ${value})`)
    }

    const page = await context.newPage()
    page.setDefaultTimeout(timeout)
    const response = await page.goto(options.url, { waitUntil: 'load' }).catch((error: Error) => {
      throw new UserError(`Couldn’t open ${options.url}: ${whyNotOpened(error, timeout)}`)
    })
    if (response && response.status() >= 400) warnings.push(`${options.url} responded with ${response.status()}`)
    await settle(page, 5_000)
    const asksLogin = async () => options.login !== false && (await isLoginPage(page, options.url))
    const howToLogin = options.login
      ? `the saved sign-in has expired. To sign in again: flowpin login ${origin}`
      : `To sign in once and remember it: flowpin login ${origin}`
    try {
      if (options.actions?.length) {
        await runActions(page, options.actions, Math.min(timeout, ACTION_TIMEOUT))
        await settle(page, 2_000)
      }
      if (options.waitFor) await waitVisible(page, options.waitFor, timeout)
      if (options.selector) await waitVisible(page, options.selector, timeout)
    } catch (error) {
      // The element is missing because a sign-in page opened instead of the screen.
      if (!(error instanceof UserError) || !(await asksLogin())) throw error
      throw new UserError(`${error.message}. This looks like a sign-in page${options.login ? ': ' : '. '}${howToLogin}`)
    }
    await page.evaluate('document.fonts.ready.then(() => true)')
    if (options.delayMs) await page.waitForTimeout(options.delayMs)
    // Here and not right after loading: the actions could have signed in as well.
    if (await asksLogin()) warnings.push(`this looks like a sign-in page${options.login ? ': ' : '. '}${howToLogin}`)

    boxes = await findBoxes(page, options)
    const animations = 'disabled'
    picture = options.selector
      ? await page.locator(options.selector).first().screenshot({ animations })
      : await page.screenshot({ animations, fullPage: options.fullPage })
  } finally {
    await context.close()
  }

  await refuseLinks(options.outFile)
  await writeFileAtomic(options.outFile, picture)
  const { width, height } = await sharp(picture).metadata()
  const meta: CaptureMeta = {
    adapter: 'web',
    target: withoutSecrets(options.url),
    device: `${options.viewport.width}×${options.viewport.height}`,
    theme,
    locale: options.locale,
    commit: currentCommit(options.root),
    capturedAt: new Date().toISOString(),
    fixture: options.fixture || undefined,
  }
  const { dir, name } = path.parse(options.outFile)
  await writeJsonAtomic(path.join(dir, `${name}.json`), meta)
  const hotspots: Record<string, number[]> = {}
  for (const [element, box] of boxes) {
    const area = box && percentBox(box, width / DENSITY, height / DENSITY)
    if (area) hotspots[element] = area
    else warnings.push(`hotspot ${element} isn’t on the screenshot, so it was skipped`)
  }
  return { path: options.outFile, width, height, meta, warnings, ...(boxes.size > 0 && { hotspots }) }
}

interface Box {
  x: number
  y: number
  width: number
  height: number
}

/** Boxes in page pixels, measured from the corner of what is about to be captured. */
async function findBoxes(page: Page, { hotspots = [], selector, fullPage }: WebCaptureOptions): Promise<Map<string, Box | undefined>> {
  const boxes = new Map<string, Box | undefined>()
  if (hotspots.length === 0) return boxes
  const boxOf = async (found: Locator) => (await found.first().boundingBox({ timeout: 1_000 }).catch(() => null)) ?? undefined
  // The browser measures from the corner of the window. A whole page starts above it once scrolled, an element inside it.
  const [scrollX, scrollY] = fullPage ? ((await page.evaluate('[scrollX, scrollY]')) as [number, number]) : [0, 0]
  const corner = (selector && (await boxOf(page.locator(selector)))) || { x: -scrollX, y: -scrollY }
  for (const target of hotspots) {
    // A page often keeps a hidden twin of the button, such as a mobile menu: the person sees the visible one.
    const box = await boxOf(page.locator(target).filter({ visible: true }))
    boxes.set(target, box && { ...box, x: box.x - corner.x, y: box.y - corner.y })
  }
  return boxes
}

/** Undefined when the element is outside the picture. */
function percentBox(box: Box, width: number, height: number): number[] | undefined {
  const [left, right] = [box.x, box.x + box.width].map((x) => Math.min(width, Math.max(0, x)))
  const [top, bottom] = [box.y, box.y + box.height].map((y) => Math.min(height, Math.max(0, y)))
  const percent = (part: number, whole: number) => Math.round((part / whole) * 10_000) / 100
  const area = [percent(left!, width), percent(top!, height), percent(right! - left!, width), percent(bottom! - top!, height)]
  return area[2]! > 0 && area[3]! > 0 ? area : undefined
}

function whyNotOpened({ message }: Error, timeout: number): string {
  const reason = message.split('\n')[0]!.replace(/^page\.goto: /, '').replace(/ at \S+$/, '')
  if (/ERR_CONNECTION_REFUSED|ERR_CONNECTION_RESET|ERR_EMPTY_RESPONSE/.test(reason)) {
    return `the app isn’t responding. Start it and try again (${reason})`
  }
  if (/ERR_NAME_NOT_RESOLVED/.test(reason)) return `there is no such address. Check it for typos (${reason})`
  if (/Timeout .* exceeded/.test(reason)) return `it didn’t load within ${timeout / 1000} s. Check that the app is running and not stuck`
  return reason
}

/** A page with constant requests never goes idle: wait a little and capture it as is. */
async function settle(page: Page, timeout: number): Promise<void> {
  await page.waitForLoadState('networkidle', { timeout }).catch(() => undefined)
}

/** A theme cookie from the saved sign-in would conflict with the one we set ourselves. */
function withoutTheme({ login, themeStore }: WebCaptureOptions): LoginState | undefined {
  if (!login || themeStore?.in !== 'cookie') return login || undefined
  return { ...login, cookies: login.cookies.filter((cookie) => cookie.name !== themeStore.key) }
}

/** Another screen was asked for, but a sign-in opened: we were redirected to its address, or the page shows a password field. */
async function isLoginPage(page: Page, requested: string): Promise<boolean> {
  const wanted = new URL(requested)
  if (LOGIN_PATH.test(wanted.pathname) || LOGIN_PATH.test(wanted.hash)) return false
  const opened = new URL(page.url())
  if (LOGIN_PATH.test(opened.pathname) || LOGIN_PATH.test(opened.hash)) return true
  return page.locator('input[type=password]').first().isVisible().catch(() => false)
}

async function waitVisible(page: Page, selector: string, timeout: number) {
  await page
    .locator(selector)
    .first()
    .waitFor({ state: 'visible', timeout })
    .catch(() => {
      throw new UserError(`Element ${selector} didn’t appear on the page within ${timeout / 1000} s`)
    })
}

function currentCommit(root: string): string | undefined {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    return undefined
  }
}
