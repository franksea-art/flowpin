import type { Feedback } from '../server/store.js'

/** Comments for the agent together with what to do about them. One text for the Stop hook and for flowpin wait. */
export function commentsBrief({ comments, approved }: Feedback, opening: string, closing: string[] = []): string {
  const flows = new Set(comments.map((comment) => comment.flowId))
  const screens = Object.entries(approved)
    .filter(([flowId, ids]) => flows.has(flowId) && ids.length > 0)
    .map(([flowId, ids]) => `${flowId} (${ids.join(', ')})`)
  return [
    opening,
    '- change: fix the code; question: answer it;',
    ...(screens.length > 0
      ? [`- the person marked these screens “Looks good”, leave them as they are unless a comment asks for a change: ${screens.join('; ')};`]
      : []),
    '- call resolve_comment (addressed or wontfix) with a note for each one;',
    '- if screens changed, capture them again and call publish_flow with the same flowId.',
    ...closing,
    'context.crop is a crop of the screen where a circle or a frame shows the place, its path is relative to the repository root. The flowpin skill explains how to capture screens and build a flow.',
    '',
    JSON.stringify(comments, null, 2),
  ].join('\n')
}
