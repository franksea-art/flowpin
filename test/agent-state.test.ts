import { describe, expect, it } from 'vitest'
import { agentView } from '../web/src/components/shell/agent-state.js'

const NOW = Date.parse('2026-01-01T12:00:00Z')
const minutesAgo = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString()
type Facts = Parameters<typeof agentView>[0]
const view = (facts: Partial<Facts>) =>
  agentView({ withAgent: [], screens: 2, approved: 0, unresolved: 0, canComment: true, waiting: false, now: NOW, ...facts })
const comments = (count: number, status: 'open' | 'acknowledged', fromRepository?: string): Facts['withAgent'] =>
  Array.from({ length: count }, () => ({ status, fromRepository }))

describe('the plaque about the agent', () => {
  it('says nothing when there is nothing to say', () => {
    expect(view({})).toBeUndefined()
    expect(view({ screens: 0 })).toBeUndefined()
  })

  it('comments nobody picked up come with a phrase, unless the agent is about to take them', () => {
    const withAgent = [...comments(2, 'open'), ...comments(1, 'acknowledged')]
    expect(view({ withAgent })).toMatchObject({ text: 'Not picked up yet: 2', phrase: expect.any(String) })
    expect(view({ withAgent: comments(2, 'open'), waiting: true })?.state).toBe('waiting')
  })

  it('picked up comments turn into “No answer yet” after 15 minutes of silence', () => {
    const withAgent = comments(3, 'acknowledged')
    expect(view({ withAgent, actedAt: minutesAgo(15) })).toEqual({ state: 'taken', text: 'With the agent: 3' })
    expect(view({ withAgent, actedAt: minutesAgo(16) })).toMatchObject({ text: 'No answer yet: 3', phrase: expect.any(String) })
    expect(view({ withAgent })?.state).toBe('silent')
  })

  it('an agent waiting for new comments doesn’t hide the ones a closed session left', () => {
    expect(view({ withAgent: comments(3, 'acknowledged'), waiting: true, actedAt: minutesAgo(90) })?.state).toBe('silent')
  })

  it('comments that came with the repository get no phrase: this agent never receives them', () => {
    expect(view({ withAgent: [...comments(1, 'open', 'print'), ...comments(2, 'acknowledged', 'print')] })).toBeUndefined()
  })

  it('every screen looks good: a phrase for the chat, even while the agent waits', () => {
    expect(view({ approved: 2, waiting: true })).toMatchObject({ state: 'good', phrase: expect.any(String) })
  })

  it('doesn’t say so with a screen or a comment left, or on an earlier iteration', () => {
    expect(view({ approved: 1 })).toBeUndefined()
    expect(view({ approved: 2, unresolved: 1 })).toBeUndefined()
    expect(view({ approved: 2, canComment: false })).toBeUndefined()
  })
})
