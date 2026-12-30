import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { defineConfig, mergeConfig, type Plugin } from 'vite'
import canvas from './vite.config'

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url))

/** The same canvas as a single HTML file with no external files. src/server/share.ts inserts the flow data. */
export default mergeConfig(
  canvas,
  defineConfig({
    publicDir: false,
    plugins: [singleFile()],
    build: {
      outDir: at('../dist/share'),
      assetsInlineLimit: Number.MAX_SAFE_INTEGER,
      modulePreload: false,
      rolldownOptions: { output: { codeSplitting: false } },
    },
  }),
)

/** The file never makes outside requests: the security policy in the page itself enforces it. */
const POLICY = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  'img-src data: blob:',
  'font-src data:',
].join('; ')

function singleFile(): Plugin {
  return {
    name: 'flowpin-single-file',
    enforce: 'post',
    async generateBundle(_, bundle) {
      const html = bundle['index.html']
      if (html?.type !== 'asset') throw new Error('The build has no index.html')
      const icon = await readFile(at('./src/assets/icon.svg'), 'base64')
      let page = String(html.source)
        .replace(/\s*<link rel="(icon|apple-touch-icon)"[^>]*>/g, '')
        .replace(
          '<meta charset="UTF-8" />',
          () =>
            `<meta charset="UTF-8" /><meta http-equiv="Content-Security-Policy" content="${POLICY}" />` +
            `<link rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,${icon}" />`,
        )
      for (const [name, file] of Object.entries(bundle)) {
        if (name === 'index.html') continue
        const path = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        if (file.type === 'chunk') {
          const code = file.code.replaceAll('</script', '<\\/script')
          page = page.replace(new RegExp(`<script[^>]*src="/${path}"[^>]*></script>`), '')
          // The script goes to the end of the page: an inline module needs both the root and the flow data.
          page = page.replace('</body>', () => `<script type="module">${code}</script></body>`)
        } else if (name.endsWith('.css')) {
          page = page.replace(new RegExp(`<link[^>]*href="/${path}"[^>]*>`), () => `<style>${String(file.source)}</style>`)
        }
        delete bundle[name]
      }
      if (/(?:src|href)="\//.test(page.replace(/<script[\s\S]*?<\/script>/g, ''))) throw new Error('The shared file still has external links')
      html.source = page
    },
  }
}
