import { createHash, randomBytes } from 'node:crypto'
import { lstat, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { z } from 'zod'
import { UserError } from './errors.js'

export function sha256(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex')
}

/** Closed to other accounts on this computer. */
export async function privateFolder(folder: string): Promise<void> {
  await mkdir(folder, { recursive: true, mode: 0o700 })
}

/** A link doesn't count as a file: see refuseLinks. */
export async function exists(file: string): Promise<boolean> {
  return lstat(file).then(
    (info) => info.isFile(),
    () => false,
  )
}

/**
 * Git recreates links on clone, so in someone else's repository a picture in .flowpin/ can be a link to a private file.
 * Reading it would put that file into a shared page, writing would destroy it. Every folder up to .flowpin/ is checked,
 * and outside of it only the nearest one: what is above belongs to the person.
 */
export async function refuseLinks(file: string): Promise<void> {
  const parts = file.split(path.sep)
  const top = parts.lastIndexOf('.flowpin')
  for (let length = top < 0 ? parts.length - 1 : top + 1; length <= parts.length; length++) {
    const item = parts.slice(0, length).join(path.sep)
    const info = await lstat(item).catch(() => undefined)
    if (info?.isSymbolicLink()) {
      throw new UserError(`${item} is a link. Flowpin doesn’t follow links in .flowpin/: replace it with a regular file or folder`)
    }
  }
}

/** Reads a picture from .flowpin/. */
export async function readPicture(file: string): Promise<Buffer> {
  await refuseLinks(file)
  return readFile(file)
}

/** Writes to a temporary file next to the target and renames it: a reader sees either the old version or the whole new one. */
export async function writeFileAtomic(file: string, data: string | Buffer, mode?: number): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true })
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`)
  try {
    await writeFile(tmp, data, { mode })
    await rename(tmp, file)
  } catch (error) {
    await rm(tmp, { force: true })
    throw error
  }
}

export async function writeJsonAtomic(file: string, value: unknown): Promise<void> {
  await refuseLinks(file)
  await writeFileAtomic(file, `${JSON.stringify(value, null, 2)}\n`)
}

/** Reads and validates JSON. No file: undefined. A broken file: a clear error instead of a silent overwrite. */
export async function readJson<T extends z.ZodType>(file: string, schema: T): Promise<z.output<T> | undefined> {
  await refuseLinks(file)
  let raw: string
  try {
    raw = await readFile(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    throw new UserError(`${file} isn’t valid JSON. It may still contain git conflict markers`, 500)
  }
  const parsed = schema.safeParse(value)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    throw new UserError(`${file} doesn’t match the schema: ${issue?.path.join('.')}: ${issue?.message}`, 500)
  }
  return parsed.data
}
