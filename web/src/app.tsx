import { ReactFlowProvider } from '@xyflow/react'
import { FluidRoot } from '@/components/fluid-root'
import { Workspace } from '@/components/shell/workspace'
import { ThemeProvider } from '@/components/theme-provider'
import { TooltipProvider } from '@/components/ui/tooltip'
import { CanvasUiProvider } from '@/hooks/use-canvas-ui'

export function App() {
  return (
    <ThemeProvider>
      <FluidRoot>
        <TooltipProvider>
          <ReactFlowProvider>
            <CanvasUiProvider>
              <Workspace />
            </CanvasUiProvider>
          </ReactFlowProvider>
        </TooltipProvider>
      </FluidRoot>
    </ThemeProvider>
  )
}
