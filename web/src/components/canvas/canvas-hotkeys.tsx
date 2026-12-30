import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { useHotkey } from '@/hooks/use-hotkey'
import { SHORTCUTS } from '@/lib/shortcuts'
import type { Iteration } from '@shared/schema'
import { ApprovalStatus } from './approved-mark'
import { useFitFlow } from './canvas-toolbar'
import { useApproval } from './use-approval'

/** Zoom and fit, as in Figma. The viewer covers the canvas, so there they are silent. */
export function CanvasHotkeys({ iteration }: { iteration: Iteration }) {
  const { canvas, viewport, viewerNode, fitNode } = useCanvasUi()
  const approval = useApproval()
  const fitFlow = useFitFlow(iteration)

  const onCanvas = (run: () => void) => (event: KeyboardEvent) => {
    if (viewerNode) return
    event.preventDefault()
    run()
  }

  useHotkey(SHORTCUTS.fitFlow.keys, onCanvas(fitFlow))
  useHotkey(
    SHORTCUTS.fitSelected.keys,
    onCanvas(() => {
      if (canvas.selectedNodeId) fitNode(canvas.selectedNodeId)
    }),
  )
  useHotkey(SHORTCUTS.zoomIn.keys, onCanvas(viewport.zoomIn), { repeat: true })
  useHotkey(SHORTCUTS.zoomOut.keys, onCanvas(viewport.zoomOut), { repeat: true })
  // The viewer's screen is the selected one too, so G answers there as well.
  useHotkey(SHORTCUTS.approve.keys, (event) => {
    const node = viewerNode ?? iteration.nodes.find((item) => item.id === canvas.selectedNodeId)
    if (!node || !approval.canApprove(node)) return
    event.preventDefault()
    // The focused "Looks good" button reads out its own pressed state.
    const onButton = event.target instanceof Element && event.target.closest('[data-approve]') !== null
    approval.toggle(node, { announce: !onButton })
  })
  return <ApprovalStatus place="canvas" />
}
