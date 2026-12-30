import { MenuItem } from '@/components/ui/menu-item'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { isShared } from '@/lib/api'
import type { FlowSummary } from '@shared/api'

/** The flow's iterations, newest first, and where the shown one sits among them. */
export function useIterations(flow: FlowSummary) {
  const { canvas } = useCanvasUi()
  const shown = canvas.iteration?.iteration ?? flow.latestIteration
  const numbers = [...flow.iterations].sort((a, b) => b - a)
  return {
    numbers,
    current: numbers.indexOf(shown),
    // The shared file holds one iteration, and "3 of 3" would send people looking for the rest.
    label: isShared ? `Iteration ${shown}` : `Iteration ${shown} of ${flow.latestIteration}`,
    /** For the narrow header: the total is visible in the menu. */
    shortLabel: `Iteration ${shown}`,
  }
}

export function IterationItems({ flow }: { flow: FlowSummary }) {
  const { canvas } = useCanvasUi()
  const { numbers, current } = useIterations(flow)
  return numbers.map((number, index) => (
    <MenuItem
      key={number}
      index={index}
      label={`Iteration ${number}${number === flow.latestIteration ? ' (latest)' : ''}`}
      checked={index === current}
      onSelect={() => canvas.selectIteration(number)}
    />
  ))
}
