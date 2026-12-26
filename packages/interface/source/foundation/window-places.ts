/**
 * Remembers where windows were and how large, so that they open there again.
 */

// A window may not have a place yet.
import { ABSENT, createPresent, findFirst, type Optional } from "@incordex/primitives";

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

/** A window that rests closer than this to an edge sticks to it. */
const SNAP_DISTANCE = 18;

/** The middle divides a window into so many parts. */
const HALVES = 2;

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

/**
 * Moves a position to an edge that is close.
 *
 * @param position The position of the window on one axis.
 * @param edges The positions at which the window touches an edge.
 * @returns The closest edge, or the position itself.
 */
function snapPosition(position: number, edges: readonly number[]): number {

  // Look for an edge that is close.
  const closeEdge = findFirst(edges, (edge) => Math.abs(edge - position) <= SNAP_DISTANCE);

  // Most positions are free.
  return closeEdge.isPresent ? closeEdge.value : position;
}

/**
 * Lets a window stick to the edge of its screen.
 *
 * @param place The place of the window.
 * @param screens The free parts of all screens.
 * @returns The place at the edge, or the same place.
 */
export function snapToEdge(place: WindowPlace, screens: readonly WindowPlace[]): WindowPlace {

  // The middle of the window decides which screen counts.
  const screen = findFirst(screens, (candidate) => isInside(place, candidate));

  // A window between two screens stays where it is.
  if (!screen.isPresent) {

    // Change nothing.
    return place;
  }

  // Take the screen out of the optional.
  const { left, top, width, height } = screen.value;

  // Both axes are independent, so a corner works too.
  return { ...place, left: snapPosition(place.left, [left, left + width - place.width]), top: snapPosition(place.top, [top, top + height - place.height]) };
}

/**
 * Tells whether a window fits on one of the screens.
 *
 * @param width The width of the window.
 * @param height The height of the window.
 * @param screens The free parts of all screens.
 * @returns True when it fits.
 */
function isFitting(width: number, height: number, screens: readonly WindowPlace[]): boolean {

  // One screen is enough.
  return screens.some((screen) => screen.width >= width && screen.height >= height);
}

/**
 * Makes a window small enough for a screen.
 *
 * @param width The wanted width.
 * @param height The wanted height.
 * @param screens The free parts of all screens.
 * @returns The width and the height.
 */
export function fitSize(width: number, height: number, screens: readonly WindowPlace[]): readonly [number, number] {

  // The system names the main screen first, and without any screen nothing has to change.
  const [mainScreen = { width, height }] = screens;

  // A window that fits on some screen keeps its size.
  const { width: screenWidth, height: screenHeight } = isFitting(width, height, screens) ? { width, height } : mainScreen;

  // Large words must not push the buttons out of the screen.
  return [Math.min(width, screenWidth), Math.min(height, screenHeight)];
}

/**
 * Tells whether the middle of a window is on a screen.
 *
 * @param place The place of the window.
 * @param screen The screen.
 * @returns True when it is.
 */
function isInside(place: WindowPlace, screen: WindowPlace): boolean {

  // Find the middle.
  const middle = place.left + place.width / HALVES;

  // The title counts for the height.
  return middle >= screen.left && middle < screen.left + screen.width && place.top >= screen.top - SNAP_DISTANCE && place.top < screen.top + screen.height;
}
