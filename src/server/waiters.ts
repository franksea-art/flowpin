import type { Feedback, Store } from './store.js'

/** The agent calls wait_for_comments in a loop. The canvas must not show the pause between calls as "not waiting". */
const WAITING_GRACE_MS = 8_000
const NOTHING: Feedback = { comments: [], approved: {} }

interface Waiter {
  wake: () => void
}

/** Holds wait_for_comments calls until the person sends comments. */
export class Waiters {
  private readonly waiters = new Set<Waiter>()
  private active = 0
  private graceTimer: NodeJS.Timeout | undefined
  waiting = false

  constructor(private readonly store: Store) {
    store.events.on('sent', () => {
      for (const waiter of [...this.waiters]) waiter.wake()
    })
  }

  /** Returns comments right away if there are any, otherwise waits. On timeout or disconnect: an empty list. */
  async wait(flowId: string | undefined, timeoutMs: number, signal: AbortSignal): Promise<Feedback> {
    const deadline = Date.now() + timeoutMs
    this.setWaiting(true)
    try {
      while (!signal.aborted) {
        // Subscribe before checking: a comment sent in between won't be lost.
        const woken = this.sleep(deadline - Date.now(), signal)
        try {
          const feedback = await this.store.feedback({ flowId })
          if (feedback.comments.length > 0) return feedback
          if ((await woken.done) !== 'woken') return NOTHING
        } finally {
          woken.cancel()
        }
      }
      return NOTHING
    } finally {
      this.releaseWaiting()
    }
  }

  private sleep(ms: number, signal: AbortSignal) {
    let finish: (reason: 'woken' | 'stopped') => void = () => undefined
    const done = new Promise<'woken' | 'stopped'>((resolve) => {
      const waiter: Waiter = { wake: () => finish('woken') }
      const stop = () => finish('stopped')
      const timer = setTimeout(stop, Math.max(0, ms))
      finish = (reason) => {
        clearTimeout(timer)
        signal.removeEventListener('abort', stop)
        this.waiters.delete(waiter)
        resolve(reason)
      }
      signal.addEventListener('abort', stop)
      this.waiters.add(waiter)
    })
    return { done, cancel: () => finish('stopped') }
  }

  private setWaiting(value: boolean): void {
    if (value) {
      this.active++
      clearTimeout(this.graceTimer)
    }
    if (this.waiting === value) return
    this.waiting = value
    this.store.events.emit('change', { type: 'agent', waiting: value })
  }

  private releaseWaiting(): void {
    this.active--
    if (this.active > 0) return
    clearTimeout(this.graceTimer)
    this.graceTimer = setTimeout(() => this.setWaiting(false), WAITING_GRACE_MS)
    this.graceTimer.unref()
  }
}
