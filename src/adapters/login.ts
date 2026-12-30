import { rm } from 'node:fs/promises'
import { isIP } from 'node:net'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import type { BrowserContext, BrowserContextOptions } from 'playwright'
import { z } from 'zod'
import { privateFolder, readJson, writeFileAtomic } from '../server/files.js'
import type { ProjectPaths } from '../server/project.js'
import { launchBrowser } from './browser.js'

/** Browser cookies and storage in the Playwright format. These are sign-in keys: never print them or put them next to screenshots. */
const LoginStateSchema = z.object({
  cookies: z.array(z.looseObject({ name: z.string(), value: z.string(), domain: z.string() })),
  origins: z.array(z.looseObject({ origin: z.string() })),
})
export type LoginState = z.infer<typeof LoginStateSchema>

const POLL_MS = 1_000

/** The state from the file has only passed a general check, Playwright verifies the rest. */
export function browserState(state: LoginState | undefined): BrowserContextOptions['storageState'] {
  return state as BrowserContextOptions['storageState']
}

function loginFile(paths: ProjectPaths, url: string): string {
  return path.join(paths.logins, `${encodeURIComponent(new URL(url).origin)}.json`)
}

export function hasLoginOrigin(url: string): boolean {
  return /^https?:$/.test(new URL(url).protocol)
}

export async function loadLogin(paths: ProjectPaths, url: string): Promise<LoginState | undefined> {
  return hasLoginOrigin(url) ? readJson(loginFile(paths, url), LoginStateSchema) : undefined
}

/** true: there was a saved sign-in, and it's deleted. */
export async function forgetLogin(paths: ProjectPaths, url: string): Promise<boolean> {
  return rm(loginFile(paths, url)).then(
    () => true,
    (error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return false
      throw error
    },
  )
}

async function saveLogin(paths: ProjectPaths, url: string, state: LoginState): Promise<void> {
  await privateFolder(paths.logins)
  await writeFileAtomic(loginFile(paths, url), JSON.stringify(state), 0o600)
}

/** Opens a visible window: the person signs in and closes it. true: there was something to remember. */
export async function login(paths: ProjectPaths, url: string): Promise<boolean> {
  const browser = await launchBrowser({ headless: false })
  try {
    const context = await browser.newContext({ viewport: null, storageState: browserState(await loadLogin(paths, url)) })
    const page = await context.newPage()
    // If it doesn't open, the person sees that in the window and fixes the address there.
    await page.goto(url).catch(() => undefined)
    return await recordLogin(context, paths, url)
  } finally {
    await browser.close().catch(() => undefined)
  }
}

/**
 * Remembers the sign-in while the browser has open pages. Once the whole browser is closed there is nobody left to ask,
 * so the state is taken once a second, not once at the end.
 */
export async function recordLogin(context: BrowserContext, paths: ProjectPaths, url: string): Promise<boolean> {
  const site = new URL(url)
  let closed = false
  context.once('close', () => (closed = true))
  context.browser()?.once('disconnected', () => (closed = true))
  let saved = ''

  const save = async (read: () => Promise<LoginState>) => {
    const state = await read().catch(() => undefined)
    if (!state) return
    const own = ownState(state, site)
    const text = JSON.stringify(own)
    if (text === saved || (own.cookies.length === 0 && own.origins.length === 0)) return
    await saveLogin(paths, url, own)
    saved = text
  }

  while (!closed && context.pages().length > 0) {
    await save(() => peek(context))
    await delay(POLL_MS)
  }
  // The window is closed but the browser is still alive: now we can also take what Playwright needs a service page for.
  if (!closed) await save(() => context.storageState({ indexedDB: true }) as Promise<LoginState>)
  return saved !== ''
}

/** Cookies and localStorage of the open pages. A full storageState() would open a tab in front of the person. */
async function peek(context: BrowserContext): Promise<LoginState> {
  const origins = new Map<string, LoginState['origins'][number]>()
  for (const page of context.pages()) {
    const storage = await page
      .evaluate<LoginState['origins'][number]>(
        '({ origin: location.origin, localStorage: Object.entries(localStorage).map(([name, value]) => ({ name, value })) })',
      )
      .catch(() => undefined)
    if (storage) origins.set(storage.origin, storage)
  }
  return { cookies: (await context.cookies()).map((cookie) => ({ ...cookie })), origins: [...origins.values()] }
}

/** Signing in with Google or GitHub leaves their cookies in the browser too. Capturing doesn't need them, so there is no reason to keep them. */
export function ownState(state: LoginState, site: URL): LoginState {
  return {
    cookies: state.cookies.filter((cookie) => sameSite(cookie.domain.replace(/^\./, ''), site.hostname)),
    origins: state.origins.filter(({ origin, localStorage, indexedDB }) => {
      const empty = [localStorage, indexedDB].every((items) => !Array.isArray(items) || items.length === 0)
      return !empty && URL.canParse(origin) && sameSite(new URL(origin).hostname, site.hostname)
    }),
  }
}

/** Own means the address itself, its subdomains, the domains above it and neighbors like app.site.com and api.site.com. */
function sameSite(host: string, site: string): boolean {
  if (host === site) return true
  if (isIP(host) || isIP(site)) return false
  if (host.endsWith(`.${site}`)) return true
  if (site.endsWith(`.${host}`)) return !isPublic(host)
  const parent = (name: string) => name.split('.').slice(1).join('.')
  return parent(host) === parent(site) && parent(site).includes('.') && !isPublic(parent(site))
}

/** Apps of different people live under these addresses: one.vercel.app and two.vercel.app are strangers to each other. */
const HOSTINGS = new Set([
  'vercel.app',
  'netlify.app',
  'pages.dev',
  'workers.dev',
  'github.io',
  'gitlab.io',
  'web.app',
  'firebaseapp.com',
  'herokuapp.com',
  'onrender.com',
  'fly.dev',
  'up.railway.app',
  'expo.app',
  'replit.app',
  'surge.sh',
  'azurewebsites.net',
  'amplifyapp.com',
  'ngrok.io',
  'ngrok.app',
  'ngrok.dev',
  'ngrok-free.app',
  'ngrok-free.dev',
  'trycloudflare.com',
  'loca.lt',
])

/** A hosting platform from the list or a two-part zone: co.uk, com.au. */
function isPublic(domain: string): boolean {
  return HOSTINGS.has(domain) || /^(co|com|org|net|gov|ac|edu)\.[a-z]{2}$/.test(domain)
}
