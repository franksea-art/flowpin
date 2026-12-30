import { CARD_HEADER } from '@shared/layout'

// The title with its description keeps its size on screen, the line above the card keeps its size on the canvas:
// the smaller the zoom, the closer they get. Change one number and recompute the others, or the description lands on
// the line or its label.

/** The zoom from which the description is visible. */
export const DESCRIPTION_FROM = { spine: 0.45, branch: 0.75 }

/** Gap between a detour line and the cards. On the main path the description fits under it; in a branch the frame keeps the line from rising. */
export const LINE_ABOVE = { spine: 56, branch: 16 }

/** Half the height of a line label, in canvas pixels: enough from 50% zoom, and below that labels are usually hidden. */
export const LABEL_HALF = 19

/** On screen, a card narrower than this would cut its title to a couple of letters that spill onto neighbours. The title isn't drawn. */
const CARD_LABEL_MIN = 72

/** The zoom from which a card of this width shows its title. */
export function labelFrom(cardWidth: number): number {
  return CARD_LABEL_MIN / cardWidth
}

/** On screen, a card narrower than this would have its title eaten by a mark's word: only the icon stays. */
const CARD_WORDS_MIN = 200

/** The zoom from which the marks of a card this wide show their word. */
export function wordsFrom(cardWidth: number): number {
  return CARD_WORDS_MIN / cardWidth
}

/** Height of a title with a description, and of a title alone, in screen pixels. */
export const TITLE_BLOCK = 40
export const TITLE_LINE = 24

/** How far the description rises above a main-path card at the smallest zoom where it is still visible. */
export const DESCRIPTION_RISE = TITLE_BLOCK / DESCRIPTION_FROM.spine - CARD_HEADER
