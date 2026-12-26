/**
 * Remembers where windows were and how large, so that they open there again.
 */

// A window may not have a place yet.
import { ABSENT, createPresent, type Optional } from "@incordex/primitives";

/** The place of a window, in the units of the style sheet. */
export interface WindowPlace {

  /** The distance from the left. */
  readonly left: number;

  /** The distance from the top. */
  readonly top: number;

  /** The width. */
  readonly width: number;

  /** The height. */
  readonly height: number;
}

/** The start of the names under which places are kept. */
const PLACE_KEY = "chatten-place/";

/** Windows whose names start like this are all of the same kind. */
const CONVERSATION_LABEL = "conversation-";

/** The place of the newest chat window. */
const NEWEST_CONVERSATION = "newest-conversation";

/** How far a new chat window is from the one before. */
const CASCADE_DISTANCE = 28;

/** The part of a title that must be visible, so that people can move the window. */
const TITLE_GRIP = 40;

/** Nothing is kept. */
const NOTHING_KEPT = "";

/**
 * Reads a place that was kept under a name.
 *
 * @param name The name.
 * @returns The place, or an absent value.
 */
function readKeptPlace(name: string): Optional<WindowPlace> {

  // The storage is shared by all windows.
  const placeText = localStorage.getItem(`${PLACE_KEY}${name}`) ?? NOTHING_KEPT;

  // Only this module writes here, so the cast is safe.
  return placeText === NOTHING_KEPT ? ABSENT : createPresent(JSON.parse(placeText) as WindowPlace);
}

/**
 * Keeps the place of a window.
 *
 * @param label The name of the window.
 * @param place The place.
 * @returns Nothing.
 */
export function keepPlace(label: string, place: WindowPlace): void {

  // Write it as text.
  localStorage.setItem(`${PLACE_KEY}${label}`, JSON.stringify(place));

  // The next new chat opens beside this one.
  if (label.startsWith(CONVERSATION_LABEL)) {

    // Remember it a second time.
    localStorage.setItem(`${PLACE_KEY}${NEWEST_CONVERSATION}`, JSON.stringify(place));
  }
}

/**
 * Moves a place down and to the right, so that both titles stay visible.
 *
 * @param place The place of the window before.
 * @returns The place of the next window.
 */
export function cascadePlace(place: WindowPlace): WindowPlace {

  // The size stays the same.
  return { ...place, left: place.left + CASCADE_DISTANCE, top: place.top + CASCADE_DISTANCE };
}

/**
 * Chooses the place of a window that opens.
 *
 * @param label The name of the window.
 * @returns The place, or an absent value when the system decides.
 */
export function choosePlace(label: string): Optional<WindowPlace> {

  // Most windows were open before.
  const ownPlace = readKeptPlace(label);

  // Look for another chat window.
  const newestPlace = label.startsWith(CONVERSATION_LABEL) ? readKeptPlace(NEWEST_CONVERSATION) : ABSENT;

  // A new chat opens beside the last one.
  return !ownPlace.isPresent && newestPlace.isPresent ? createPresent(cascadePlace(newestPlace.value)) : ownPlace;
}

/**
 * Tells whether people can reach the title of a window. A screen can be gone since the last time.
 *
 * @param place The place of the window.
 * @param screens The places of all screens.
 * @returns True when enough of the title is visible.
 */
export function isReachable(place: WindowPlace, screens: readonly WindowPlace[]): boolean {

  // Check the title against every screen.
  return screens.some(
    (screen) =>
      place.left + place.width > screen.left + TITLE_GRIP &&
      place.left < screen.left + screen.width - TITLE_GRIP &&
      place.top >= screen.top &&
      place.top < screen.top + screen.height - TITLE_GRIP,
  );
}
