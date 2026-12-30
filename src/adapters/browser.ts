import type { Browser, LaunchOptions } from 'playwright'
import { UserError } from '../server/errors.js'

/** Playwright's own Chromium renders the same for everyone, so it goes first. If it's missing, use a browser that is already installed. */
const CHANNELS = [undefined, 'chrome', 'msedge']
const NOT_INSTALLED = /Executable doesn't exist|is not found/
/** Playwright turns the browser's own protection off by default. On Linux it often can't start with it, in containers for one. */
const chromiumSandbox = process.platform !== 'linux'

export async function launchBrowser(options: LaunchOptions = {}): Promise<Browser> {
  const { chromium } = await import('playwright')
  for (const channel of CHANNELS) {
    try {
      return await chromium.launch({ chromiumSandbox, ...options, channel })
    } catch (error) {
      if (!(error instanceof Error) || !NOT_INSTALLED.test(error.message)) throw error
    }
  }
  throw new UserError(
    'Capturing needs a browser: Google Chrome, Microsoft Edge or Chromium. To install Chromium once, run in the flowpin folder: npx playwright install chromium',
  )
}
