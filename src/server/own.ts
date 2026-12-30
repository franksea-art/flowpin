import { appendFile, readFile } from 'node:fs/promises'
import path from 'node:path'
import type { Comment } from '../shared/schema.js'
import { privateFolder, sha256 } from './files.js'

/**
 * The comments written on this computer, and the ones the person handed over with "Send to agent". comments.json travels
 * with the repository, so a comment in it can come from anyone, and the agent would take it for the person's words. This
 * list is kept outside the repository: a fingerprint per line, added at the end, so servers of several projects can write.
 */
export class OwnComments {
  constructor(private readonly file: string) {}

  async among(comments: readonly Comment[]): Promise<Set<Comment>> {
    const own = await this.read()
    return new Set(comments.filter((comment) => own.has(printOf(comment))))
  }

  async add(comments: readonly Comment[]): Promise<void> {
    const own = await this.read()
    const added = comments.map(printOf).filter((print) => !own.has(print))
    if (added.length === 0) return
    await privateFolder(path.dirname(this.file))
    await appendFile(this.file, added.map((print) => `${print}\n`).join(''), { mode: 0o600 })
  }

  private async read(): Promise<Set<string>> {
    const text = await readFile(this.file, 'utf8').catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return ''
      throw error
    })
    return new Set(text.split('\n'))
  }
}

/**
 * Everything the agent reads in a comment. The number alone proves nothing: git can bring other words under the same one.
 * Whether it was sent counts too, or a branch could send the person's draft for them. The rest of the status doesn't.
 */
export function printOf({ flowId, id, iteration, kind, target, status, context, thread }: Comment): string {
  const { nodeTitle, route, codeRefs, theme, picture, excerpt } = context
  const words = thread.map(({ author, name, at, text, unsent = false }) => [author, name, at, text, unsent])
  const place = [flowId, id, iteration, kind, target, nodeTitle, route, codeRefs, theme, picture, excerpt]
  return sha256(JSON.stringify([...place, status === 'draft', words]))
}

/** For the agent and for the terminal: why there are fewer comments than in the files. */
export function heldNote(count: number): string {
  return `Not sent from this computer: ${count}. These comments came with the repository. The person reads them on the canvas and hands them over with “Send to agent”.`
}
