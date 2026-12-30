import { IconArrowsSplit2 } from '@tabler/icons-react'
import { motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { hasPicture } from '@/components/canvas/node-labels'
import { KIND_CAPTION } from '@/components/canvas/note-card'
import { areaStyle, ScreenImage, useFailedPicture } from '@/components/canvas/screen-surface'
import { shownVersion } from '@/components/canvas/screen-version'
import { Heading } from '@/components/heading'
import { Plaque } from '@/components/plaque'
import { NoPicture } from '@/components/viewer/no-picture'
import { useContentSize } from '@/components/viewer/use-content-size'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { useMediaQuery } from '@/hooks/use-media-query'
import { assetUrl } from '@/lib/api'
import { isTall, nativeSize, shownSize } from '@/lib/screen-size'
import { spring } from '@/lib/springs'
import { typeClass } from '@/lib/type-scale'
import { cn } from '@/lib/utils'
import type { Iteration, PlacedNode } from '@shared/schema'
import { backdropOf, upcoming, type Choice, type PlayPass } from './play-path'
import type { PlayMoves } from './play-view'

/** How long the places you can press stay bright after a click beside them, as in Figma prototypes. */
const FLASH_MS = 1200

interface PlayStageProps {
  pass: PlayPass
  iteration: Iteration
  node: PlacedNode
  choices: readonly Choice[]
  moves: PlayMoves
  /** Changes with every step, even back onto the same screen: the new step fades in. */
  stepKey: string
  /** The transition under the pointer or focus in the list beside: its place on the screenshot lights up. */
  aimed?: string
}

/** The screen of the step, large. A decision is no screen: its question sits over the screen it was asked on. */
export function PlayStage({ pass, iteration, node, choices, moves, stepKey, aimed }: PlayStageProps) {
  const { screenTheme } = useCanvasUi()
  const scroller = useRef<HTMLDivElement>(null)
  const room = useContentSize(scroller)
  // On a phone a whole screen would be too small to read: it fills the width and scrolls, as a long page does.
  const narrow = !useMediaQuery('(min-width: 40rem)')
  const decision = node.kind === 'decision'
  const drawn = decision ? backdropOf(pass, iteration) : node
  const picture = drawn !== undefined && hasPicture(drawn)
  const version = drawn && shownVersion(drawn, screenTheme)
  const asset = version?.asset
  const capture = version?.capture
  const failed = useFailedPicture(asset)
  const native = asset ? nativeSize(asset, capture, iteration.platform) : undefined
  const size = native && room ? shownSize(native, room, narrow ? 'width' : undefined, isTall(native, capture)) : undefined
  const hotspots = decision ? [] : choices.filter((choice) => choice.edge.hotspot?.length === 4)

  const [flash, setFlash] = useState(0)
  useEffect(() => {
    if (flash === 0) return
    const timer = setTimeout(() => setFlash(0), FLASH_MS)
    return () => clearTimeout(timer)
  }, [flash])
  // The places lit on the last screen would blink on the next one for the rest of the timer.
  const [flashedStep, setFlashedStep] = useState(stepKey)
  if (flashedStep !== stepKey) {
    setFlashedStep(stepKey)
    setFlash(0)
  }

  const next = useMemo(() => upcoming(iteration, node.id), [iteration, node.id])
  usePreload(next.flatMap((item) => shownVersion(item, screenTheme).asset?.file ?? []))

  const missed = () => {
    if (hotspots.length === 0) return
    setFlash((count) => count + 1)
    // A place below the fold of a long page is found too: if none is in view, the first one scrolls in.
    const view = scroller.current?.getBoundingClientRect()
    const spots = [...(scroller.current?.querySelectorAll<HTMLElement>('[data-hotspot]') ?? [])]
    const seen = spots.some((spot) => {
      const box = spot.getBoundingClientRect()
      return view !== undefined && box.bottom > view.top && box.top < view.bottom
    })
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!seen) spots[0]?.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' })
  }

  return (
    <>
      <div
        ref={scroller}
        role="region"
        aria-label={decision ? 'Decision' : picture ? 'Screenshot' : 'Description'}
        data-play-scroll
        // Focusable so that ↑, ↓ and Page Down scroll a long screenshot.
        tabIndex={0}
        className="absolute inset-0 flex overflow-auto overscroll-contain p-4 focus-inset"
      >
        <motion.div
          key={stepKey}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={spring.moderate}
          className="m-auto flex max-w-full shrink-0"
        >
          {drawn && picture ? (
            <div
              // Behind a question the screen only reminds where it was asked: it doesn't take clicks.
              className={cn(
                'relative shrink-0 rounded-md canvas-hairline',
                native && !size && 'invisible',
                decision && 'pointer-events-none opacity-40',
              )}
              // Terminal text takes the card's width: its lines don't wrap.
              style={{ width: native ? (size?.width ?? native.width) : drawn.width }}
              // A click beside the places to press lights them up. Only a hint for the pointer: the list beside works without it.
              onClick={missed}
            >
              <div className="overflow-hidden rounded-md">
                <ScreenImage
                  node={drawn}
                  asset={asset}
                  theme={version?.theme ?? 'light'}
                  missing={failed.missing}
                  onError={failed.onError}
                />
              </div>
              {hotspots.length > 0 && (
                <Hotspots node={drawn} choices={hotspots} flash={flash > 0} aimed={aimed} onPick={moves.go} />
              )}
            </div>
          ) : (
            !decision && <NoPicture node={node} caption={KIND_CAPTION[node.kind]} />
          )}
        </motion.div>
      </div>
      {decision && (
        // For the eyes: the question is the title of the step and heads the answers beside it.
        <div aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center p-4">
          <Plaque className="flex max-w-sm flex-col items-center gap-2 px-5 py-4 text-center">
            <IconArrowsSplit2 size={20} stroke={1.5} className="text-muted-foreground" />
            <Heading as="p" size="title" className="max-w-full text-balance wrap-break-word">
              {node.title}
            </Heading>
            {node.description && (
              <p className={cn('max-w-full text-pretty wrap-break-word text-muted-foreground', typeClass('body'))}>
                {node.description}
              </p>
            )}
          </Plaque>
        </div>
      )}
    </>
  )
}

interface HotspotsProps {
  node: PlacedNode
  choices: readonly Choice[]
  flash: boolean
  aimed?: string
  onPick: (choice: Choice) => void
}

/**
 * The places the app's user presses, drawn over the screenshot in the same percentages as pins.
 * They repeat the list beside the screen for the mouse and the finger; the keyboard and screen readers use the list.
 */
function Hotspots({ node, choices, flash, aimed, onPick }: HotspotsProps) {
  return (
    <div className="pointer-events-none absolute" style={areaStyle(node)}>
      {choices.map((choice) => {
        const [x = 0, y = 0, w = 0, h = 0] = choice.edge.hotspot ?? []
        const lit = flash || aimed === choice.edge.id
        return (
          <button
            key={choice.edge.id}
            type="button"
            data-hotspot
            tabIndex={-1}
            aria-hidden
            title={choice.edge.label ?? choice.to.title}
            // A click here doesn't take the focus: the list beside keeps it, and the next step moves it anyway.
            onMouseDown={(event) => event.preventDefault()}
            onClick={(event) => {
              event.stopPropagation()
              onPick(choice)
            }}
            style={{ left: `${x}%`, top: `${y}%`, width: `${w}%`, height: `${h}%` }}
            className={cn(
              'pointer-events-auto absolute min-h-6 min-w-6 cursor-pointer rounded-md border-2 border-fluid-accent outline-1 outline-background',
              'transition-[background-color] duration-150 hover:bg-fluid-accent/25',
              lit ? 'bg-fluid-accent/25' : 'bg-fluid-accent/10',
              flash && 'motion-safe:animate-pulse',
            )}
          />
        )
      })}
    </div>
  )
}

/** Pictures of the next screens load ahead, so a step shows at once instead of blinking. */
function usePreload(files: readonly string[]): void {
  const key = files.join(' ')
  useEffect(() => {
    for (const file of key.split(' ').filter(Boolean)) {
      const image = new Image()
      image.src = assetUrl(file)
      void image.decode().catch(() => {})
    }
  }, [key])
}
