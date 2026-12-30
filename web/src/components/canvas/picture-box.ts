import type { Rect } from '@xyflow/react'
import { CARD_HEADER, TEXT_LINE_HEIGHT, TEXT_PADDING } from '@shared/layout'
import type { PlacedNode } from '@shared/schema'

/**
 * Terminal text: pin percentages count its lines only, without the padding, since the server finds the line under a pin by them.
 * Nothing for a screenshot: there the percentages are of the whole image.
 */
export function textLines(node: PlacedNode): { inset: number; height: number } | undefined {
  if (node.asset || node.text === undefined) return undefined
  return { inset: TEXT_PADDING, height: node.text.split('\n').length * TEXT_LINE_HEIGHT }
}

/** The box pin percentages are measured against, in canvas coordinates: under the card's header. */
export function pictureRect(node: PlacedNode): Rect {
  const surface = { x: node.x, y: node.y + CARD_HEADER, width: node.width, height: node.height - CARD_HEADER }
  const lines = textLines(node)
  if (!lines) return surface
  return {
    x: surface.x + lines.inset,
    y: surface.y + lines.inset,
    width: surface.width - 2 * lines.inset,
    height: lines.height,
  }
}
