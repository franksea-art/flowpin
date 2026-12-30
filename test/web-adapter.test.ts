import { mkdir, readFile, stat, symlink } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import type { Browser } from 'playwright'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { parseAction } from '../src/adapters/actions.js'
import { launchBrowser } from '../src/adapters/browser.js'
import { loadImage } from '../src/adapters/file.js'
import { forgetLogin, loadLogin, ownState, recordLogin } from '../src/adapters/login.js'
import { captureIn, darkFile, type WebCaptureOptions } from '../src/adapters/web.js'
import { captureList, captureShot, parseThemeStore, readShots } from '../src/cli/capture.js'
import { projectPaths } from '../src/server/project.js'
import { UserError } from '../src/server/errors.js'
import { ConfigSchema } from '../src/shared/schema.js'
import { tempProject, writeText } from './helpers.js'

const page = (body: string, script = '') =>
  `<!doctype html><meta name="viewport" content="width=device-width"><body style="margin:0;background:#fff">${body}<script>${script}</script></body>`

/** A miniature app: cookie sign-in, theme in localStorage, a screen that clicks repaint. */
const PAGES: Record<string, string> = {
  '/': page('<button style="width:120px;height:40px">OK</button>'),
  '/login': page(
    '<input type="password"><button id="enter">Sign in</button>',
    "enter.onclick = () => { document.cookie = 'session=1; path=/'; location.href = '/account' }",
  ),
  '/long': page(
    '<div style="height:1000px"></div><div id="panel" style="position:relative;width:200px;height:100px"><button id="deep" style="position:absolute;left:50px;top:20px;width:100px;height:40px">Go</button></div><p id="gone" style="display:none">x</p><p id="unseen" style="visibility:hidden">x</p>',
  ),
  '/twins': page(
    '<button class="save" style="visibility:hidden;position:absolute;left:0;top:0;width:50px;height:20px">Save</button><button class="save" style="position:absolute;left:39px;top:211px;width:195px;height:422px">Save</button><button class="draft" style="display:none">Draft</button><button class="draft" style="visibility:hidden">Draft</button>',
  ),
  '/theme': page('', "document.body.style.background = localStorage.getItem('mode') === 'night' ? '#000' : '#fff'"),
  '/steps': page(
    '<input id="name"><button id="go">Next</button>',
    "go.onclick = () => { if (document.getElementById('name').value === 'Zoë') document.body.innerHTML = '<p id=done>Done</p><style>body{background:#00f!important}</style>' }",
  ),
}

// Nothing to test without a browser. Any other launch error is a breakage, and the tests must fail on it.
const probe = await launchBrowser().catch((error: unknown) => {
  if (error instanceof UserError && error.message.startsWith('Capturing needs a browser')) return undefined
  throw error
})
await probe?.close()

describe.skipIf(!probe)('web adapter', { timeout: 20_000 }, () => {
  let browser: Browser
  let base: string
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url!, 'http://localhost')
    if (pathname === '/account' && !request.headers.cookie?.includes('session=1')) {
      return response.writeHead(302, { location: '/login' }).end()
    }
    const body = pathname === '/account' ? page('<h1>Account</h1>') : PAGES[pathname]
    response.writeHead(body ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' }).end(body ?? page('Not found'))
  })

  beforeAll(async () => {
    browser = await launchBrowser()
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })
  afterAll(async () => {
    await browser?.close()
    server.close()
  })

  const shoot = (root: string, route: string, patch: Partial<WebCaptureOptions> = {}) =>
    captureIn(browser, {
      url: base + route,
      root,
      viewport: { width: 390, height: 844 },
      outFile: path.join(root, 'captures/screen.png'),
      timeoutMs: 1_500,
      ...patch,
    })
  /** Color of the bottom right corner: only background there. */
  const corner = async (file: string) => {
    const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true })
    return [...data.subarray(data.length - info.channels)]
  }

  it('captures a screen and an element, writes capture data next to them', async () => {
    const root = await tempProject()
    const screen = await shoot(root, '/', { theme: 'dark', fixture: true })
    expect([screen.width, screen.height]).toEqual([780, 1688])
    expect(screen.warnings).toEqual([])
    expect(JSON.parse(await readFile(path.join(root, 'captures/screen.json'), 'utf8'))).toMatchObject({
      adapter: 'web',
      device: '390×844',
      theme: 'dark',
      fixture: true,
    })
    expect((await loadImage({ path: 'captures/screen.png' }, root, 'screen')).capture).toMatchObject({ theme: 'dark' })

    const button = await shoot(root, '/', { outFile: path.join(root, 'captures/button.png'), selector: 'button' })
    expect([button.width, button.height]).toEqual([240, 80])

    // The dark version goes next to the light one and doesn't overwrite it.
    expect(darkFile(path.join(root, 'captures/screen.png'))).toBe(path.join(root, 'captures/screen@dark.png'))
  })

  it.skipIf(process.platform === 'win32')("doesn't overwrite a capture that is a link", async () => {
    const root = await tempProject()
    await writeText(root, 'target', 'keep me')
    await mkdir(path.join(root, 'captures'))
    await symlink(path.join(root, 'target'), path.join(root, 'captures/screen.png'))
    await expect(shoot(root, '/')).rejects.toThrow(/is a link/)
    expect(await readFile(path.join(root, 'target'), 'utf8')).toBe('keep me')
  })

  it('measures where an element is on the screenshot, in percent', async () => {
    const root = await tempProject()
    expect((await shoot(root, '/', { hotspots: ['button'] })).hotspots).toEqual({ button: [0, 0, 30.77, 4.74] })

    const panel = await shoot(root, '/long', { selector: '#panel', hotspots: ['#deep'] })
    expect(panel.hotspots).toEqual({ '#deep': [25, 20, 50, 40] })

    const actions = ['scroll 600', 'wait 300'].map(parseAction)
    // Scrolled to the bottom of the 1150 px page: the window shows it from 306 px down, the whole page from the top.
    const window = await shoot(root, '/long', { actions, hotspots: ['#deep'] })
    expect(window.hotspots).toEqual({ '#deep': [12.82, 84.6, 25.64, 4.74] })
    const whole = await shoot(root, '/long', { fullPage: true, actions, hotspots: ['#deep'] })
    expect(whole.hotspots).toEqual({ '#deep': [12.82, 88.7, 25.64, 3.48] })
  })

  it('measures the visible element when a hidden twin comes before it', async () => {
    const root = await tempProject()
    const { hotspots, warnings } = await shoot(root, '/twins', { hotspots: ['.save'] })
    expect(hotspots).toEqual({ '.save': [10, 25, 50, 50] })
    expect(warnings).toEqual([])
  })

  it('warns and skips an element when every match is hidden', async () => {
    const root = await tempProject()
    const { hotspots, warnings } = await shoot(root, '/twins', { hotspots: ['.draft'] })
    expect(hotspots).toEqual({})
    expect(warnings).toEqual(['hotspot .draft isn’t on the screenshot, so it was skipped'])
  })

  it("warns about an element that isn't on the screenshot and still captures", async () => {
    const root = await tempProject()
    const missing = ['#none', '#gone', '#unseen', '#deep']
    const { hotspots, warnings } = await shoot(root, '/long', { hotspots: missing })
    expect(hotspots).toEqual({})
    expect(warnings).toEqual(missing.map((element) => `hotspot ${element} isn’t on the screenshot, so it was skipped`))
  })

  it('warns without a sign-in; picks up a saved one and shows it nowhere', async () => {
    const root = await tempProject()
    const paths = projectPaths(root)
    const url = `${base}/account`
    const outside = await shoot(root, '/account')
    expect(outside.warnings).toEqual([`this looks like a sign-in page. To sign in once and remember it: flowpin login ${base}`])
    expect((await shoot(root, '/account', { login: false })).warnings).toEqual([])
    expect((await shoot(root, '/login')).warnings).toEqual([])

    const context = await browser.newContext()
    const window = await context.newPage()
    await window.goto(`${base}/login`)
    const recording = recordLogin(context, paths, url)
    await window.evaluate("document.cookie = 'session=1'; localStorage.setItem('token', 'secret-token')")
    await window.close()
    expect(await recording).toBe(true)
    await context.close()

    const file = path.join(paths.logins, `${encodeURIComponent(base)}.json`)
    // The sign-in is outside the project: it can't get into git.
    expect(path.relative(root, file).startsWith('..')).toBe(true)
    expect((await stat(paths.logins)).mode & 0o777).toBe(0o700)
    expect((await stat(file)).mode & 0o777).toBe(0o600)

    const inside = await shoot(root, '/account', { login: await loadLogin(paths, url) })
    expect(inside.warnings).toEqual([])
    expect(await readFile(path.join(root, 'captures/screen.json'), 'utf8')).not.toMatch(/secret-token|session/)

    expect(await forgetLogin(paths, url)).toBe(true)
    expect(await loadLogin(paths, url)).toBeUndefined()
    expect(await forgetLogin(paths, url)).toBe(false)
  })

  it('judges a sign-in page by what was captured, not by what opened', async () => {
    const root = await tempProject()
    const actions = (...list: string[]) => ({ actions: list.map(parseAction) })
    const entered = await shoot(root, '/account', actions('fill input => hunter2', 'click #enter', 'wait h1'))
    expect(entered.warnings).toEqual([])

    const hint = `This looks like a sign-in page. To sign in once and remember it: flowpin login ${base}`
    await Promise.all([
      expect(shoot(root, '/account', { timeoutMs: 500, ...actions('click #pay') })).rejects.toThrow(hint),
      expect(shoot(root, '/account', { timeoutMs: 500, waitFor: '#pay' })).rejects.toThrow(hint),
      expect(shoot(root, '/', { timeoutMs: 500, ...actions('click #pay') })).rejects.toThrow(/^(?!.*flowpin login)/),
    ])
  })

  it('app not running or not responding: says in plain words what to do', async () => {
    const root = await tempProject()
    // The "silent" server accepts a request and never answers; the closed one leaves its port free.
    const silent = createServer(() => {})
    const closed = createServer()
    const [silentUrl, closedUrl] = await Promise.all(
      [silent, closed].map(async (item) => {
        await new Promise<void>((resolve) => item.listen(0, '127.0.0.1', resolve))
        return `http://127.0.0.1:${(item.address() as AddressInfo).port}/`
      }),
    )
    await new Promise((resolve) => closed.close(resolve))
    try {
      await Promise.all([
        expect(shoot(root, '', { url: closedUrl! })).rejects.toThrow('the app isn’t responding. Start it and try again'),
        expect(shoot(root, '', { url: silentUrl!, timeoutMs: 500 })).rejects.toThrow('it didn’t load within 0.5 s'),
        expect(shoot(root, '', { url: 'http://flowpin.invalid/', timeoutMs: 10_000 })).rejects.toThrow(/there is no such address|INTERNET_DISCONNECTED/),
      ])
    } finally {
      silent.closeAllConnections()
      silent.close()
    }
  })

  it('sets the theme the app keeps itself and notices identical screenshots', async () => {
    const root = await tempProject()
    const shot = { node: 'theme', url: `${base}/theme`, viewport: '390x844', theme: 'both' as const }
    const blind = await captureShot(browser, shot, root, ConfigSchema.parse({}))
    expect(blind.warnings.join()).toMatch(/identical: the app probably keeps the theme itself/)

    const config = ConfigSchema.parse({ capture: { theme: { in: 'localStorage', key: 'mode', light: 'day', dark: 'night' } } })
    const { image, imageDark, warnings } = await captureShot(browser, shot, root, config)
    expect(warnings).toEqual([])
    expect(await corner(image.path)).toEqual([255, 255, 255])
    expect(await corner(imageDark!.path)).toEqual([0, 0, 0])
  })

  it('runs actions in order and names the one that broke', async () => {
    const root = await tempProject()
    const actions = ['fill #name => Zoë', 'click #go', 'wait #done'].map(parseAction)
    expect(await corner((await shoot(root, '/steps', { actions })).path)).toEqual([0, 0, 255])

    // The typed text may be a password: the error doesn't include it.
    await Promise.all([
      expect(
        shoot(root, '/steps', { timeoutMs: 500, actions: ['click #go', 'fill #name => Zoë', 'wait #done'].map(parseAction) }),
      ).rejects.toThrow('Action 3 of 3 “wait #done” failed: the element didn’t appear within 0.5 s'),
      expect(shoot(root, '/', { timeoutMs: 500, actions: [parseAction('fill #none => hunter2')] })).rejects.toThrow(
        /^(?!.*hunter2).*fill #none/,
      ),
    ])
  })

  it("captures a list, and one broken screen doesn't take down the rest", async () => {
    const root = await tempProject()
    await writeText(
      root,
      'screens.json',
      JSON.stringify([
        { node: 'home', url: '/', hotspots: ['button'] },
        { node: 'broken', url: 'http://127.0.0.1:1/' },
        { node: 'night', url: '/theme', theme: 'both', themeStore: 'localStorage:mode=day,night' },
        { node: 'missing', url: '/nowhere' },
      ]),
    )
    const shots = await readShots(path.join(root, 'screens.json'), { viewport: '390x844' }, base)
    const warnings: string[] = []
    const result = await captureList(shots, root, ConfigSchema.parse({}), (id, text) => warnings.push(`${id}: ${text}`))
    expect(result.nodes).toEqual([
      { id: 'home', image: { path: '.flowpin/captures/home.png' } },
      {
        id: 'night',
        image: { path: '.flowpin/captures/night.png' },
        imageDark: { path: '.flowpin/captures/night@dark.png' },
      },
      { id: 'missing', image: { path: '.flowpin/captures/missing.png' } },
    ])
    expect(result.hotspots).toEqual({ home: { button: [0, 0, 30.77, 4.74] } })
    expect(result.failed).toEqual([{ id: 'broken', error: expect.stringMatching(/^Couldn’t open http:\/\/127\.0\.0\.1:1\//) }])
    expect(warnings).toEqual([`missing: ${base}/nowhere responded with 404`])
  })
})

describe('sign-in', () => {
  it("keeps only its own: Google cookies from signing in with Google don't stay", () => {
    const cookie = (domain: string) => ({ name: 'a', value: 'b', domain })
    const domains = (site: string, all: string[]) =>
      ownState({ cookies: all.map(cookie), origins: [] }, new URL(site)).cookies.map((item) => item.domain)
    expect(domains('https://app.site.com', ['.site.com', 'api.site.com', '.google.com', 'notsite.com'])).toEqual(['.site.com', 'api.site.com'])
    expect(domains('http://127.0.0.1:3000', ['127.0.0.1', '10.0.0.1'])).toEqual(['127.0.0.1'])
    expect(domains('https://site.com', ['site.com', 'other.com'])).toEqual(['site.com'])
  })

  it('on shared hosting and two-part zones neighbors are foreign, own subdomains are not', () => {
    const domains = (site: string, all: string[]) =>
      ownState({ cookies: all.map((domain) => ({ name: 'a', value: 'b', domain })), origins: [] }, new URL(site)).cookies.map(
        (item) => item.domain,
      )
    expect(domains('https://mine.vercel.app', ['mine.vercel.app', 'api.mine.vercel.app', 'other.vercel.app', 'vercel.app'])).toEqual([
      'mine.vercel.app',
      'api.mine.vercel.app',
    ])
    expect(domains('https://mine.ngrok-free.app', ['other.ngrok-free.app'])).toEqual([])
    expect(domains('https://shop.co.uk', ['shop.co.uk', '.shop.co.uk', 'www.shop.co.uk', 'bank.co.uk'])).toEqual([
      'shop.co.uk',
      '.shop.co.uk',
      'www.shop.co.uk',
    ])
    expect(domains('https://app.shop.co.uk', ['api.shop.co.uk', '.shop.co.uk'])).toEqual(['api.shop.co.uk', '.shop.co.uk'])
  })
})

describe('capture script', () => {
  it('understands actions and the theme location, reports a typo right away', () => {
    expect(parseAction("fill input[name='a'] => b => c")).toMatchObject({ verb: 'fill', target: "input[name='a']", value: 'b => c' })
    expect(parseAction('press Enter')).toMatchObject({ verb: 'press', target: 'Enter', value: undefined })
    expect(() => parseAction('tap #x')).toThrow(/Unknown action “tap”/)
    expect(() => parseAction('fill #x')).toThrow(/needs an element and a text separated by “ => ”/)
    expect(parseThemeStore('cookie:theme')).toEqual({ in: 'cookie', key: 'theme', light: 'light', dark: 'dark' })
    expect(parseThemeStore('localStorage:ui.mode=day,night')).toEqual({ in: 'localStorage', key: 'ui.mode', light: 'day', dark: 'night' })
    expect(() => parseThemeStore('theme')).toThrow(/Can’t tell where the theme is kept/)
  })

  it.each(['fill #pass hunter2', 'fill #pass=>hunter2', 'fill#pass => hunter2', 'fil #pass => hunter2', 'fill => hunter2'])(
    "doesn't repeat the password in the error: %s",
    (source) => {
      expect(() => parseAction(source)).toThrow(/^(?![^]*hunter2)[^]*fill/)
    },
  )

  it('finds a typo, a duplicate and a partial address in a --list file', async () => {
    const root = await tempProject()
    const read = async (list: unknown, base?: string) => {
      await writeText(root, 'list.json', JSON.stringify(list))
      return readShots(path.join(root, 'list.json'), { theme: 'both' }, base)
    }
    await expect(read([{ node: 'a', url: '/' }])).rejects.toThrow(/isn’t a full address/)
    await expect(read([{ node: 'a', url: '/', waitfor: '#x' }], 'http://localhost')).rejects.toThrow(/screen 1.*waitfor/)
    await expect(read([{ node: 'a', url: '/' }, { node: 'a', url: '/b' }], 'http://localhost')).rejects.toThrow(/listed twice/)
    expect(await read([{ node: 'a', url: '/', theme: 'dark' }, { node: 'b', url: '/b' }], 'http://localhost')).toMatchObject([
      { node: 'a', url: 'http://localhost/', theme: 'dark' },
      { node: 'b', url: 'http://localhost/b', theme: 'both' },
    ])
  })
})
