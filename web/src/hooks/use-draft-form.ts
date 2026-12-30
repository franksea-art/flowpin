import { useAction } from './use-action'
import { useCanvasUi } from './use-canvas-ui'
import { NEW_COMMENT_TEXT } from './use-draft'
import { useKeptText } from './use-kept-text'

/** A new comment: text, saving and canceling. The same for the form at the pin and the field in the panel. */
export function useDraftForm() {
  const { canvas, draft: controls, screenTheme } = useCanvasUi()
  const { draft, nudges, discard } = controls
  const { text, change, forget } = useKeptText(NEW_COMMENT_TEXT)
  const { pending, error, run } = useAction()

  const node = canvas.iteration?.nodes.find((item) => item.id === draft?.nodeId)
  const moved = draft !== undefined && canvas.iteration?.iteration !== draft.iteration && node?.change !== 'same'
  const otherTheme = draft?.theme && node?.assetDark && draft.theme !== screenTheme ? draft.theme : undefined
  const filled = text.trim() !== ''

  const cancel = () => {
    forget()
    discard()
  }
  const save = async () => {
    const value = text.trim()
    if (!draft || !value || pending) return
    const { target, kind, theme } = draft
    if (await run(() => canvas.addComment({ target, kind, theme, text: value }))) cancel()
  }

  return {
    text,
    change,
    filled,
    pending,
    error,
    save,
    cancel,
    /** Saving sends the comment to the agent at once: there's no draft to edit or delete. */
    instant: canvas.state?.config.sendMode === 'instant',
    /** The screen changed while the user was writing. */
    moved,
    /** Screens were switched while the user was writing: the comment stays with the earlier version. */
    themeNote:
      otherTheme &&
      (otherTheme === 'dark'
        ? 'This comment is on the dark version of the screen, but the light one is shown.'
        : 'This comment is on the light version of the screen, but the dark one is shown.'),
    /** The user tried to leave without finishing. */
    unfinished: nudges > 0 && filled,
  }
}
