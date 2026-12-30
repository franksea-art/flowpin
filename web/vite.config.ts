import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url))

export default defineConfig({
  root: at('.'),
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@shared': at('../src/shared'),
      '@': at('./src'),
      // The component library can preview PDF files, the canvas never does, and pdfjs weighs half a megabyte.
      'pdfjs-dist': at('./src/lib/no-pdf.ts'),
    },
  },
  build: { outDir: at('../dist/web'), emptyOutDir: true },
})
