import type { Page } from 'playwright'
import { UserError } from '../server/errors.js'

const VERBS = ['click', 'fill', 'press', 'hover', 'scroll', 'wait'] as const
const HELP =
  'click ELEMENT, fill ELEMENT => TEXT, press Enter (or ELEMENT => Enter), hover ELEMENT, scroll 600 (or ELEMENT), wait 500 (or ELEMENT)'

export interface Action {
  /** As the agent wrote it: this is how the action is called in an error. */
  source: string
  verb: (typeof VERBS)[number]
  target: string
  value?: string
}

export function parseAction(source: string): Action {
  const [, verb = '', rest = ''] = /^\s*(\S+)\s*([\s\S]*)$/.exec(source) ?? []
  const known = VERBS.find((item) => item === verb)
  const split = rest.indexOf(' => ')
  const withValue = split >= 0 && (known === 'fill' || known === 'press')
  const target = (withValue ? rest.slice(0, split) : rest).trim()
  const value = withValue ? rest.slice(split + 4) : undefined
  // A password may follow the verb, so only the verb goes into the error: for fill as well as for typos like fil or fill#pass.
  const name = /^[\p{L}-]*/u.exec(verb)![0]
  if (name === 'fill' && (!target || value === undefined)) {
    throw new UserError('Invalid fill action: it needs an element and a text separated by “ => ”, for example fill #name => Anna')
  }
  if (!known || !target) throw new UserError(`Unknown action${name && ` “${name}”`}. Available: ${HELP}`)
  return { source, verb: known, target, value }
}

export async function runActions(page: Page, actions: readonly Action[], timeout: number): Promise<void> {
  for (const [i, action] of actions.entries()) {
    await run(page, action, timeout).catch((error: Error) => {
      const reason = /Timeout .* exceeded/.test(error.message)
        ? `the element didn’t appear within ${timeout / 1000} s, or something covers it`
        : error.message.split('\n')[0]
      // The text in fill may be a password: only the element goes into the error.
      const shown = action.verb === 'fill' ? `fill ${action.target}` : action.source.trim()
      throw new UserError(`Action ${i + 1} of ${actions.length} “${shown}” failed: ${reason}`)
    })
  }
}

async function run(page: Page, { verb, target, value }: Action, timeout: number): Promise<void> {
  const element = () => page.locator(target).first()
  const number = /^-?\d+$/.test(target) ? Number(target) : undefined
  switch (verb) {
    case 'click':
      return element().click({ timeout })
    case 'hover':
      return element().hover({ timeout })
    case 'fill':
      return element().fill(value ?? '', { timeout })
    case 'press':
      return value === undefined ? page.keyboard.press(target) : element().press(value.trim(), { timeout })
    case 'scroll':
      if (number === undefined) return element().scrollIntoViewIfNeeded({ timeout })
      await page.evaluate(`window.scrollBy({ top: ${number}, behavior: 'instant' })`)
      return
    case 'wait':
      return number === undefined ? element().waitFor({ state: 'visible', timeout }) : page.waitForTimeout(Math.max(0, number))
  }
}
