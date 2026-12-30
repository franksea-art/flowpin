import { useState } from 'react'
import { useCanvasUi } from './use-canvas-ui'

/** A field whose text isn't lost when the field itself leaves the screen. Call forget after saving or canceling. */
export function useKeptText(key: string, initial = '') {
  const { texts } = useCanvasUi()
  const [text, setText] = useState(() => texts.get(key) ?? initial)

  const change = (value: string) => {
    texts.set(key, value)
    setText(value)
  }
  const forget = () => {
    texts.delete(key)
    setText('')
  }
  return { text, change, forget }
}
