/**
 * Cuts lists into pieces.
 */

/** The position of the first element of a piece. */
const FIRST_POSITION = 0;

/**
 * Cuts a list into pieces.
 *
 * @param elements The list.
 * @param pieceLength The most elements of one piece.
 * @returns The pieces in order.
 */
export function cutIntoPieces<Element>(elements: readonly Element[], pieceLength: number): readonly (readonly Element[])[] {

  // Every element whose position is a multiple of the length starts a piece.
  return elements.flatMap((_element, position) => (position % pieceLength === FIRST_POSITION ? [elements.slice(position, position + pieceLength)] : []));
}
