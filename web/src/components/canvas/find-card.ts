/** The screen card's title on the canvas: focus returns there after the viewer and Play, and lands there from a list. */
export function cardHeaderOf(nodeId: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(
    `.react-flow__node[data-id="${CSS.escape(nodeId)}"] [data-card-header]`,
  )
}
