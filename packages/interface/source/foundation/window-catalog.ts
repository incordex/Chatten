/**
 * The windows of Chatten with their sizes.
 */

/** The names of all windows. */
export type WindowView = "main" | "conversation" | "chats" | "away" | "buddy-info" | "setup" | "recovery-words" | "add-buddy" | "postage" | "profile" | "picture" | "saving" | "room";

/** Which window to open. */
export interface WindowRequest {

  /** The kind of window. */
  readonly view: WindowView;

  /** The buddy to whom the window belongs, or an empty text. */
  readonly screenName: string;
}

/** How large a window is. */
export interface WindowSize {

  /** The width in pixels. */
  readonly width: number;

  /** The height in pixels. */
  readonly height: number;

  /** Whether people can change the size. */
  readonly isResizable: boolean;
}

/** The size of each window. */
export const WINDOW_SIZES: Readonly<Record<WindowView, WindowSize>> = {
  main: { width: 270, height: 600, isResizable: true },
  conversation: { width: 500, height: 510, isResizable: true },
  chats: { width: 540, height: 550, isResizable: true },
  away: { width: 350, height: 290, isResizable: false },
  "buddy-info": { width: 440, height: 410, isResizable: true },
  setup: { width: 500, height: 370, isResizable: false },
  "recovery-words": { width: 450, height: 345, isResizable: false },
  "add-buddy": { width: 320, height: 215, isResizable: false },
  postage: { width: 400, height: 340, isResizable: false },
  profile: { width: 380, height: 270, isResizable: false },
  picture: { width: 380, height: 235, isResizable: false },
  saving: { width: 410, height: 455, isResizable: false },
  room: { width: 340, height: 440, isResizable: true },
};

/** The parameter of the page address that names the window. */
const VIEW_PARAMETER = "view";

/** The parameter of the page address that names the buddy. */
const SCREEN_NAME_PARAMETER = "screen-name";

/** The page of every window. */
const WINDOW_PAGE = "index.html";

/** Stands for a missing parameter. */
const NO_VALUE = "";

/**
 * Creates the address of the page of a window.
 *
 * @param request The window.
 * @returns The address.
 */
export function createWindowAddress(request: WindowRequest): string {

  // The page reads both parameters when it starts.
  return `${WINDOW_PAGE}?${new URLSearchParams([[VIEW_PARAMETER, request.view], [SCREEN_NAME_PARAMETER, request.screenName]]).toString()}`;
}

/**
 * Tells whether a text names a window.
 *
 * @param text The text.
 * @returns True for the names in the catalog.
 */
function isWindowView(text: string): text is WindowView {

  // The catalog is complete.
  return Object.hasOwn(WINDOW_SIZES, text);
}

/**
 * Reads which window this page is.
 *
 * @returns The window. It is the main window when the address names none.
 */
export function readWindowRequest(): WindowRequest {

  // Read the address of the page.
  const parameters = new URLSearchParams(location.search);

  // Missing parameters become empty texts.
  const view = parameters.get(VIEW_PARAMETER) ?? NO_VALUE;

  // The program starts with the main window.
  return { view: isWindowView(view) ? view : "main", screenName: parameters.get(SCREEN_NAME_PARAMETER) ?? NO_VALUE };
}

/**
 * Gives each window a name of its own, so that it opens only once.
 *
 * @param request The window.
 * @returns The name.
 */
export function createWindowLabel(request: WindowRequest): string {

  // Screen names contain only characters that are allowed here.
  return request.screenName === NO_VALUE ? request.view : `${request.view}-${request.screenName.toLowerCase()}`;
}
