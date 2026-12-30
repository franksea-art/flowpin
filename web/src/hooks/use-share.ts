import { shareFile } from '@/lib/api'
import { saveFile } from '@/lib/screen-picture'
import { useAction } from './use-action'
import { useCanvasUi } from './use-canvas-ui'

export interface Share {
  /** The server is building the file. It can't be started again meanwhile. */
  pending: boolean
  /** The shown iteration has sent comments: drafts never go into the file. */
  hasSent: boolean
  download: (options: { comments: boolean }) => void
}

/** The shown iteration as one file. Errors go to a notice over the canvas: by then the menu is closed. */
export function useShare(): Share {
  const { iteration, everyComment } = useCanvasUi().canvas
  const { pending, run } = useAction('notice')
  return {
    pending,
    hasSent: everyComment.some((comment) => comment.status !== 'draft'),
    download: (options) => {
      if (pending || !iteration) return
      void run(async () => saveFile(await shareFile(iteration.flowId, iteration.iteration, options)))
    },
  }
}
