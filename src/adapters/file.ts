import { readFile } from 'node:fs/promises'
import path from 'node:path'
import sharp, { type Metadata } from 'sharp'
import { UserError } from '../server/errors.js'
import { CaptureMetaSchema, type CaptureMeta, type ImageInput } from '../shared/schema.js'

const MAX_BYTES = 40 * 1024 * 1024
const EXTENSIONS: Record<string, 'png' | 'jpg' | 'webp'> = { png: 'png', jpeg: 'jpg', webp: 'webp' }

export interface LoadedImage {
  data: Buffer
  extension: 'png' | 'jpg' | 'webp'
  width: number
  height: number
  capture?: CaptureMeta
}

/** The file adapter: the agent supplied the image itself, as a path or in base64. Here it is read and checked. */
export async function loadImage(image: ImageInput, root: string, nodeId: string): Promise<LoadedImage> {
  const data = image.path !== undefined ? await readImageFile(image.path, root, nodeId) : decodeBase64(image.base64 ?? '', nodeId)
  if (data.length > MAX_BYTES) {
    throw new UserError(`Screen “${nodeId}”: the image is larger than ${MAX_BYTES / 1024 / 1024} MB`)
  }

  let metadata: Metadata
  try {
    metadata = await sharp(data).metadata()
  } catch {
    throw new UserError(`Screen “${nodeId}”: the file doesn’t open as an image. Use PNG, JPEG or WebP`)
  }
  const extension = EXTENSIONS[metadata.format ?? '']
  if (!extension) {
    throw new UserError(`Screen “${nodeId}”: the ${metadata.format} format isn’t supported. Use PNG, JPEG or WebP`)
  }
  return {
    data,
    extension,
    // autoOrient: the size with EXIF rotation applied, the way a browser shows the image.
    width: metadata.autoOrient.width,
    height: metadata.autoOrient.height,
    capture: image.path !== undefined ? await readCaptureMeta(image.path, root) : undefined,
  }
}

async function readImageFile(file: string, root: string, nodeId: string): Promise<Buffer> {
  try {
    return await readFile(path.resolve(root, file))
  } catch {
    throw new UserError(`Screen “${nodeId}”: image ${file} not found. The path is relative to the repository root ${root}`)
  }
}

function decodeBase64(value: string, nodeId: string): Buffer {
  const data = Buffer.from(value.replace(/^data:image\/[a-z+]+;base64,/, ''), 'base64')
  if (data.length === 0) throw new UserError(`Screen “${nodeId}”: the base64 is empty or broken`)
  return data
}

/** The capture adapter puts <name>.json with the capture details next to the screenshot. */
async function readCaptureMeta(file: string, root: string): Promise<CaptureMeta | undefined> {
  const { dir, name } = path.parse(path.resolve(root, file))
  try {
    return CaptureMetaSchema.parse(JSON.parse(await readFile(path.join(dir, `${name}.json`), 'utf8')))
  } catch {
    return undefined
  }
}
