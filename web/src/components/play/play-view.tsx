import { Dialog } from '@base-ui/react/dialog'
import { motion } from 'motion/react'
import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { cardHeaderOf } from '@/components/canvas/find-card'
import { countOf } from '@/components/format'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { NEW_COMMENT_TEXT } from '@/hooks/use-draft'
import { pressed } from '@/hooks/use-hotkey'
import { usePopupExit } from '@/hooks/use-popup-exit'
import { SHORTCUTS, type Shortcut } from '@/lib/shortcuts'
import { spring } from '@/lib/springs'
import { cn } from '@/lib/utils'
import type { Iteration } from '@shared/schema'
import { PlaySide } from './play-side'
import { PlayStage } from './play-stage'
import { backTo, choicesFrom, currentStep, goBack, seenBefore, take, type Choice, type PlayPass } from './play-path'

/**
 * Typing, the comment type switch and the column's edge have keys of their own: Play's keys stay quiet there.
 * The comment field counts while it's open; folded, it's a line like any button.
 */
const OWN_KEYS = 'input, textarea, select, [contenteditable], [role="separator"], [data-new-comment]:has(textarea)'

/** The person picked a way with the mouse or a key: everything a step needs, in one place for the stage and the side. */
export interface PlayMoves {
  go: (choice: Choice) => void
  back: () => void
  backTo: (index: number) => void
}

/** The flow one screen at a time, the way its user goes through it. Nothing here changes the flow. */
export function PlayView() {
  const { canvas, play, stopPlay, viewerNode, playOpener, dialog } = useCanvasUi()
  const open = play !== undefined
  const popup = useRef<HTMLDivElement>(null)
  // While Play fades out the pass is already gone, but something still has to be shown.
  const [shown, setShown] = useState(play)
  if (play && play !== shown) setShown(play)

  const onOpenChange = (_: boolean, details: Dialog.Root.ChangeEventDetails) => {
    // The viewer opened from Play lies on top of it: Esc there closes the viewer only.
    if (viewerNode) return details.cancel()
    stopPlay()
  }
  const { actionsRef, rootOpen, change, finish } = usePopupExit(open, onOpenChange, spring.moderate)
  const iteration = canvas.iteration

  return (
    <Dialog.Root open={rootOpen} onOpenChange={change} actionsRef={actionsRef}>
      <Dialog.Portal>
        <Dialog.Popup
          ref={popup}
          data-play
          // Canvas and viewer keys stay quiet here: Play has keys of its own.
          data-hotkeys-off
          // The list of keys opened from the viewer over Play: a click beside it closes it, as over the viewer.
          inert={dialog !== undefined}
          // On the screenshot first: a long page scrolls from the keyboard at once.
          initialFocus={() => popup.current?.querySelector<HTMLElement>('[data-play-scroll]') ?? true}
          // Back on the canvas, focus lands on the screen you stopped on, as after the viewer.
          finalFocus={() => (shown && cardHeaderOf(currentStep(shown).nodeId)) ?? playOpener.current ?? true}
          className={cn(
            'fixed inset-0 z-(--z-modal) flex flex-col bg-canvas text-foreground outline-none sm:flex-row',
            !open && 'pointer-events-none',
          )}
          render={
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: open ? 1 : 0 }}
              transition={open ? spring.moderate : spring.moderate.exit}
              onAnimationComplete={() => {
                if (!open) finish()
              }}
            />
          }
        >
          {shown && iteration && <PlayBody pass={shown} iteration={iteration} live={open} />}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function stage(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-play-scroll]')
}

/** The screen of the step holds the focus between steps: Play's keys work from there, and ↑ ↓ scroll a long page. */
function toStage(): void {
  stage()?.focus({ preventScroll: true })
}

interface PlayBodyProps {
  pass: PlayPass
  iteration: Iteration
  /** False while Play fades out: a late click must not start the pass again. */
  live: boolean
}

function PlayBody({ pass, iteration, live }: PlayBodyProps) {
  const { setPlay, draft, draftPlace, texts } = useCanvasUi()
  const step = currentStep(pass)
  const node = iteration.nodes.find((item) => item.id === step.nodeId)
  const choices = useMemo(() => choicesFrom(iteration, step.nodeId), [iteration, step.nodeId])
  const number = pass.steps.length

  const set = (next: PlayPass) => {
    if (!live || next === pass) return
    // A typed comment is on this step's screen and would be left behind: finish or cancel it first, as in the viewer.
    if (draftPlace === 'panel' && texts.get(NEW_COMMENT_TEXT)?.trim()) return draft.nudge()
    draft.dropEmpty()
    setPlay(next)
  }
  const moves: PlayMoves = {
    go: (choice) => set(take(pass, choice.edge)),
    back: () => set(goBack(pass)),
    backTo: (index) => set(backTo(pass, index)),
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!live || event.defaultPrevented || event.repeat) return
    const native = event.nativeEvent
    const is = (shortcut: Shortcut) => pressed(native, shortcut.keys)
    const target = event.target instanceof Element ? event.target : undefined
    if (target?.closest(OWN_KEYS)) return
    // A focused button presses itself on Enter; terminal text wider than the window scrolls sideways on the arrows.
    const onControl = Boolean(target?.closest('button, a'))
    const scrollsSideways = Boolean(target?.matches('[data-play-scroll]') && target.scrollWidth > target.clientWidth)
    // The list holds 1–9 twice, typed and by key position: the typed digit comes first and wins.
    const match = SHORTCUTS.playChoose.keys.findIndex((combo) => pressed(native, [combo]))
    const digit = match < 0 ? -1 : match % 9

    if (digit >= 0 && choices[digit]) {
      moves.go(choices[digit])
    } else if (is(SHORTCUTS.playNext) && choices.length === 1 && choices[0]) {
      if ((event.key === 'Enter' && onControl) || (event.key === 'ArrowRight' && scrollsSideways)) return
      moves.go(choices[0])
    } else if (is(SHORTCUTS.playBack) && pass.steps.length > 1) {
      if (event.key === 'ArrowLeft' && scrollsSideways) return
      moves.back()
    } else {
      return
    }
    event.preventDefault()
  }

  const stepKey = `${number}:${step.nodeId}`
  // The row under the pointer goes away with its step and never reports leaving.
  const [aim, setAim] = useState<{ step: string; edge: string }>()
  const aimed = aim?.step === stepKey ? aim.edge : undefined
  const onAim = (edgeId: string | undefined) => setAim(edgeId === undefined ? undefined : { step: stepKey, edge: edgeId })

  // The button just pressed is gone with its step: focus moves to the new screen, so the keys go on working.
  useLayoutEffect(() => {
    stage()?.scrollTo(0, 0)
    const active = document.activeElement
    if (!active || active === document.body || !active.closest('[data-play]')) toStage()
  }, [stepKey])

  if (!node) return null
  const spoken = [
    `${node.title}, step ${number}`,
    seenBefore(pass) ? 'You’ve been here before' : undefined,
    choices.length === 0
      ? 'End of this path'
      : node.kind === 'decision'
        ? countOf(choices.length, 'answer', 'answers')
        : countOf(choices.length, 'way forward', 'ways forward'),
  ]
    .filter(Boolean)
    .join('. ')

  return (
    // The keys listen on the whole of Play: the screenshot and the column beside it.
    <div onKeyDown={onKeyDown} className="contents">
      <div className="relative min-h-0 min-w-0 flex-1">
        <PlayStage
          pass={pass}
          iteration={iteration}
          node={node}
          choices={choices}
          moves={moves}
          stepKey={stepKey}
          aimed={aimed}
        />
      </div>
      <PlaySide
        pass={pass}
        iteration={iteration}
        node={node}
        choices={choices}
        moves={moves}
        onAim={onAim}
        toStage={toStage}
      />
      {/* Focus doesn't move to every new screen, so a screen reader hears the step from here. */}
      <span role="status" className="sr-only">
        {spoken}
      </span>
    </div>
  )
}
