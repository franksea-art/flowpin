import { IconCheck, IconCopy } from '@tabler/icons-react'
import { useEffect, useState } from 'react'
import { libraryIcon } from '@/components/library-icon'
import { Button } from '@/components/ui/button'

const CheckIcon = libraryIcon(IconCheck)
const CopyIcon = libraryIcon(IconCopy)

interface CopyButtonProps {
  text: string
  label?: string
  /** The text itself isn't on screen: show it under the button on failure, otherwise there's nothing to select. */
  reveal?: boolean
}

export function CopyButton({ text, label = 'Copy', reveal = false }: CopyButtonProps) {
  const [result, setResult] = useState<'copied' | 'failed'>()

  // Only "Copied" fades. The hint after a failure stays until it's followed or the button is pressed again.
  useEffect(() => {
    if (result !== 'copied') return
    const timer = setTimeout(() => setResult(undefined), 2000)
    return () => clearTimeout(timer)
  }, [result])

  const copy = () =>
    navigator.clipboard.writeText(text).then(
      () => setResult('copied'),
      () => setResult('failed'),
    )

  return (
    <>
      <Button
        type="button"
        variant="tertiary"
        leadingIcon={result === 'copied' ? CheckIcon : CopyIcon}
        onClick={() => void copy()}
      >
        <span aria-live="polite">
          {result === 'copied' ? 'Copied' : result === 'failed' ? 'Couldn’t copy. Select the text' : label}
        </span>
      </Button>
      {/* No width of its own: a long text wraps under the row instead of stretching the plaque. */}
      {reveal && result === 'failed' && <span className="w-0 min-w-full pr-2 pb-1 select-all">{text}</span>}
    </>
  )
}
