import type { Asset } from '@shared/schema'
import { assetUrl } from './api'

const PNG = 'image/png'
/** How long to keep the file in memory after the click: the browser doesn't start saving it right away. */
const KEEP_FILE_MS = 60_000

/** Figma and most design tools take a PNG from the clipboard. A JPEG or WebP screenshot is redrawn into one. */
export async function pngOf(asset: Asset): Promise<Blob> {
  const url = assetUrl(asset.file)
  if (asset.file.endsWith('.png')) return new Blob([await readImage(url)], { type: PNG })
  const image = new Image()
  image.src = url
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  const context = canvas.getContext('2d')
  if (!context) throw new Error('No 2D canvas')
  context.drawImage(image, 0, 0)
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The PNG came out empty'))), PNG),
  )
}

/** A shared file forbids every request, data: addresses too, so its pictures are decoded by hand. */
async function readImage(url: string): Promise<Blob> {
  if (url.startsWith('data:')) {
    const [head = '', body = ''] = url.split(',', 2)
    if (!head.endsWith(';base64') || body === '') throw new Error('The picture isn’t in the file')
    return new Blob([Uint8Array.from(atob(body), (char) => char.charCodeAt(0))])
  }
  const response = await fetch(url)
  if (!response.ok) throw new Error(`The server responded with ${response.status}`)
  return response.blob()
}

/** Safari allows writing to the clipboard only while the click is being handled, so the picture goes in as a promise. */
export async function copyPicture(png: Promise<Blob>): Promise<void> {
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) throw new Error('No image clipboard')
  await navigator.clipboard.write([new ClipboardItem({ [PNG]: png })])
}

export function saveFile(file: File): void {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), KEEP_FILE_MS)
}

/** “Goal Journey – Paywall – dark.png”: what a designer sees in Downloads or in Figma's layer name. */
export function pictureName(parts: readonly (string | undefined)[]): string {
  const clean = (part: string) => part.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim()
  const name = parts.flatMap((part) => (part ? [clean(part)] : [])).filter(Boolean)
  return `${name.join(' – ') || 'Screen'}.png`
}
