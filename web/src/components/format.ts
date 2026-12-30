const dateTime = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
const day = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short' })
const ago = new Intl.RelativeTimeFormat('en-US', { style: 'short' })

export function formatDate(value: string | undefined): string {
  const date = new Date(value ?? '')
  return Number.isNaN(date.getTime()) ? '—' : dateTime.format(date)
}

/** "17 min ago", and past a week the day and month. */
export function formatAgo(value: string | undefined, now: number): string {
  const time = new Date(value ?? '').getTime()
  if (Number.isNaN(time)) return '—'
  const minutes = Math.floor((now - time) / 60_000)
  // The computer's clock can shift: "in a minute" makes no sense for something already written.
  if (minutes < 1) return 'just now'
  const passed = (count: number, unit: 'minute' | 'hour' | 'day') => ago.format(-count, unit).replace('.', '')
  if (minutes < 60) return passed(minutes, 'minute')
  if (minutes < 24 * 60) return passed(Math.floor(minutes / 60), 'hour')
  const days = Math.floor(minutes / (24 * 60))
  return days <= 7 ? passed(days, 'day') : day.format(time)
}

/** "1 screen", "5 screens". */
export function countOf(count: number, one: string, many: string): string {
  return `${count} ${pluralOf(count, one, many)}`
}

export function pluralOf(count: number, one: string, many: string): string {
  return count === 1 ? one : many
}
