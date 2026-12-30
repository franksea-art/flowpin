import type { NodeState } from '@shared/schema'
import { Mark } from './mark'
import { NODE_STATE } from './node-labels'

export function NodeStateLabel({ state }: { state?: NodeState }) {
  if (!state || state === 'default') return null
  const { label, icon: Glyph } = NODE_STATE[state]
  return (
    <Mark
      lead={<Glyph aria-hidden size={12} stroke={1.5} />}
      label={label}
      className={state === 'error' ? 'text-error-text' : undefined}
    />
  )
}
