import { IconX } from '@tabler/icons-react'
import { FluidList, FluidRow } from '@/components/fluid-list'
import { IconButton } from '@/components/icon-button'
import { PanelTitle } from '@/components/panel-title'
import { Scroll } from '@/components/scroll'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { isShared } from '@/lib/api'
import { useSize } from '@/lib/size-context'
import { cn } from '@/lib/utils'
import { ReviewProgress } from './review-progress'
import { OpenCount, ScreenTree } from './screen-tree'
import { SearchButton } from './search-dialog'

/** Left panel: the project's flows and the open flow's screens. The shared file has a single flow, so there's nothing to pick. */
export function FlowList() {
  const { canvas, panels, draft } = useCanvasUi()
  const { state, flow, iteration, selectFlow } = canvas
  const size = useSize()
  const captionText = cn('text-muted-foreground', size.type.caption)
  const caption = cn('px-4 pt-2 pb-1', captionText)
  const name = isShared ? 'Screens' : 'Flows and screens'

  return (
    <nav aria-label={name} className="flex min-h-0 flex-1 flex-col">
      <PanelTitle title={state?.project.name || name} hint={state?.project.root || undefined}>
        <div className="flex shrink-0 items-center">
          {/* A narrow screen has no tool column, and its bottom row has no room left. */}
          {!panels.docked && iteration && <SearchButton side="bottom" />}
          <IconButton label={`Hide ${name.toLowerCase()}`} data-panel-hide onClick={() => panels.set('flows', false)}>
            <IconX />
          </IconButton>
        </div>
      </PanelTitle>
      <Scroll>
        {!isShared && (
          <>
            <h3 id="flows-caption" className={caption}>
              Flows
            </h3>
            <FluidList className="px-2">
              <ul aria-labelledby="flows-caption" className="flex flex-col">
                {state?.flows.map((item, index) => {
                  const current = item.flowId === flow?.flowId
                  return (
                    <li key={item.flowId}>
                      <FluidRow
                        index={index}
                        selected={current}
                        aria-current={current ? 'page' : undefined}
                        title={item.title}
                        onClick={() => {
                          draft.dropEmpty()
                          if (!current) selectFlow(item.flowId)
                          panels.closeOverlay()
                        }}
                        className={cn(
                          'items-start gap-2 px-2 py-2 lg:pointer-fine:py-1.25',
                          size.text,
                          current ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
                        )}
                      >
                        <span className="line-clamp-2 min-w-0 flex-1 wrap-break-word">{item.title}</span>
                        <OpenCount count={item.activeComments} />
                      </FluidRow>
                    </li>
                  )
                })}
              </ul>
            </FluidList>
          </>
        )}
        {iteration && (
          <>
            <div className="flex items-center justify-between gap-2 pt-2 pr-2 pb-1 pl-4">
              <h3 id="screens-caption" className={captionText}>
                Screens
              </h3>
              <ReviewProgress place="canvas" sign />
            </div>
            <ScreenTree iteration={iteration} labelledBy="screens-caption" />
          </>
        )}
      </Scroll>
    </nav>
  )
}
