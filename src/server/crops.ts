import sharp, { type Sharp } from 'sharp'
import type { CommentTarget } from '../shared/schema.js'
import { refuseLinks, writeFileAtomic } from './files.js'

const MAX_WIDTH = 1200
const MAX_HEIGHT = 1600
const AREA_MARGIN = 1.3

/** A crop around the pin with a circle, or around the area with a frame. For a comment on the whole screen: the whole screen, no marker. */
export async function writeCrop(picture: Buffer, target: CommentTarget, outFile: string): Promise<void> {
  await refuseLinks(outFile)
  const source = sharp(picture).autoOrient()
  const save = async (crop: Sharp) => {
    const fitted = crop.resize({ width: MAX_WIDTH, height: MAX_HEIGHT, fit: 'inside', withoutEnlargement: true })
    await writeFileAtomic(outFile, await fitted.png().toBuffer())
  }
  if (target.type !== 'point' && target.type !== 'area') return save(source)

  const { data, info } = await source.png().toBuffer({ resolveWithObject: true })
  const size = target.type === 'area' ? target : { w: 0, h: 0 }
  const region = cropRegion(info.width, info.height, target.x + size.w / 2, target.y + size.h / 2, size)
  const mark =
    target.type === 'area'
      ? frame(region, (info.width * target.w) / 100, (info.height * target.h) / 100)
      : circle(region)
  // The marker is drawn before downscaling, so the crop and the resize are separate sharp passes.
  const marked = await sharp(data)
    .extract({ left: region.left, top: region.top, width: region.width, height: region.height })
    .composite([{ input: mark, left: 0, top: 0 }])
    .png()
    .toBuffer()
  await save(sharp(marked))
}

/** x and y are the center. An area gets a margin around it, so the agent sees what it belongs to. */
export function cropRegion(
  imageWidth: number,
  imageHeight: number,
  xPercent: number,
  yPercent: number,
  area: { w: number; h: number } = { w: 0, h: 0 },
) {
  const side = Math.min(1600, Math.max(360, Math.round(Math.max(imageWidth, imageHeight) * 0.35)))
  const around = (size: number, percent: number) => Math.round(((size * percent) / 100) * AREA_MARGIN)
  const width = Math.min(imageWidth, Math.max(Math.round(side * 1.25), around(imageWidth, area.w)))
  const height = Math.min(imageHeight, Math.max(side, around(imageHeight, area.h)))
  const px = Math.round((imageWidth * xPercent) / 100)
  const py = Math.round((imageHeight * yPercent) / 100)
  const left = clamp(Math.round(px - width / 2), 0, imageWidth - width)
  const top = clamp(Math.round(py - height / 2), 0, imageHeight - height)
  return { left, top, width, height, markerX: px - left, markerY: py - top }
}

type Region = ReturnType<typeof cropRegion>

function circle(region: Region): Buffer {
  const { width, height, markerX: x, markerY: y } = region
  const r = Math.max(16, Math.round(Math.min(width, height) * 0.06))
  const stroke = Math.max(3, Math.round(r / 5))
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="#fff" stroke-width="${stroke * 2}"/>
      <circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="#f0047f" stroke-width="${stroke}"/>
      <circle cx="${x}" cy="${y}" r="${stroke}" fill="#f0047f" stroke="#fff" stroke-width="1"/>
    </svg>`,
  )
}

function frame({ width, height, markerX, markerY }: Region, w: number, h: number): Buffer {
  const stroke = Math.max(3, Math.round(Math.min(width, height) * 0.01))
  const box = `x="${markerX - w / 2}" y="${markerY - h / 2}" width="${w}" height="${h}" rx="${stroke}" fill="none"`
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <rect ${box} stroke="#fff" stroke-width="${stroke * 2}"/>
      <rect ${box} stroke="#f0047f" stroke-width="${stroke}"/>
    </svg>`,
  )
}

/** For a text screen: the line under the pin, or the lines of the area, and three lines on each side. */
export function textExcerpt(text: string, yPercent: number, hPercent = 0): string {
  const lines = text.split('\n')
  const first = clamp(Math.floor((lines.length * yPercent) / 100), 0, lines.length - 1)
  const last = clamp(Math.ceil((lines.length * (yPercent + hPercent)) / 100) - 1, first, lines.length - 1)
  const start = Math.max(0, first - 3)
  return lines
    .slice(start, last + 4)
    .map((line, i) => (start + i >= first && start + i <= last ? `> ${line}` : `  ${line}`))
    .join('\n')
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}
