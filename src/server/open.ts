import { spawn } from 'node:child_process'

/** Opens a link in the default browser. FLOWPIN_NO_OPEN=1 turns it off, for tests and headless machines. */
export function openInBrowser(url: string): void {
  if (process.env.FLOWPIN_NO_OPEN) return
  const [command, args] =
    process.platform === 'darwin'
      ? ['open', [url]]
      : process.platform === 'win32'
        ? ['cmd', ['/c', 'start', '""', url.replaceAll('&', '^&')]]
        : ['xdg-open', [url]]
  const child = spawn(command, args, { stdio: 'ignore', detached: true })
  child.on('error', () => console.error(`Couldn’t open the browser. The canvas is here: ${url}`))
  child.unref()
}
