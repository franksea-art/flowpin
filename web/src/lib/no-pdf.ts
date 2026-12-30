/**
 * Stands in for pdfjs-dist, which weighs half a megabyte. A library component can preview PDF files,
 * the canvas never does. The alias lives in web/vite.config.ts and web/tsconfig.json.
 */
interface Viewport {
  width: number
  height: number
}

interface PdfDocument {
  getPage: (number: number) => Promise<{
    getViewport: (options: { scale: number }) => Viewport
    render: (options: { canvas: HTMLCanvasElement; viewport: Viewport }) => { promise: Promise<void> }
  }>
}

export const version = ''
export const GlobalWorkerOptions = { workerSrc: '' }

export function getDocument(_: { data: ArrayBuffer }): { promise: Promise<PdfDocument> } {
  return { promise: Promise.reject(new Error('PDF previews are not included in the canvas build')) }
}
