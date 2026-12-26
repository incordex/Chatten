/**
 * A small desktop for the preview in a browser. Each window of Chatten is a frame that can be moved.
 */

// The style sheet and the windows.
import "./styles/chatten.css";
import { findFirst, type Optional } from "@incordex/primitives";
import { createElement } from "./foundation/elements.ts";
import { followTheme } from "./foundation/theme.ts";
import { createWindowAddress, createWindowLabel, WINDOW_SIZES, type WindowRequest } from "./foundation/window-catalog.ts";
import { choosePlace, keepPlace } from "./foundation/window-places.ts";
import type { PreviewMessage } from "./foundation/window-host.ts";

/** The place of the first window. */
const FIRST_OFFSET = 24;

/** How far each window is from the one before. */
const OFFSET_STEP = 28;

/** The width of the main window with some space beside it. */
const MAIN_WINDOW_SPACE = 276;

/** The number of windows on an empty desktop. */
const NO_WINDOWS = 0;

/** One window. */
const ONE_WINDOW = 1;

/** The unit of the style sheet. */
const PIXELS = "px";

/** The windows from the back to the front. */
const windowFrames: HTMLIFrameElement[] = [];

/**
 * Lets the style sheet draw the windows in the right order.
 *
 * @returns Nothing.
 */
function arrangeWindows(): void {

  // Later windows are in front.
  windowFrames.forEach((windowFrame, position) => {

    // Moving the element itself would load the page again.
    windowFrame.style.zIndex = String(position);
  });
}

/**
 * Brings a window to the front.
 *
 * @param windowFrame The window.
 * @returns Nothing.
 */
function raiseWindow(windowFrame: HTMLIFrameElement): void {

  // Take the window out of the list.
  removeFromList(windowFrame);

  // Put it at the end.
  windowFrames.push(windowFrame);

  // Show the new order.
  arrangeWindows();
}

/**
 * Takes a window out of the list.
 *
 * @param windowFrame The window.
 * @returns Nothing.
 */
function removeFromList(windowFrame: HTMLIFrameElement): void {

  // The native method gives a negative position for a new window.
  const position = windowFrames.indexOf(windowFrame);

  // New windows are not in the list.
  if (position >= NO_WINDOWS) {

    // Remove exactly one.
    windowFrames.splice(position, ONE_WINDOW);
  }
}

/**
 * Shows an open window again.
 *
 * @param windowFrame The window.
 * @param isWanted Whether the person asked for it.
 * @returns Nothing.
 */
function showAgain(windowFrame: HTMLIFrameElement, isWanted: boolean): void {

  // Nobody wants to lose the window in which they write.
  if (isWanted) {

    // Show it.
    windowFrame.hidden = false;

    // Put it in front of the others.
    raiseWindow(windowFrame);
  }
}

/**
 * Opens a window, or brings it to the front.
 *
 * @param request The window.
 * @param isWanted Whether the person asked for the window. Otherwise, an open window stays where it is.
 * @returns Nothing.
 */
function openWindow(request: WindowRequest, isWanted: boolean): void {

  // Each window opens only once.
  const label = createWindowLabel(request);

  // Look for an open window.
  const openFrame = findFirst(windowFrames, (windowFrame) => windowFrame.name === label);

  // Each window has only one frame.
  if (openFrame.isPresent) {

    // Bring it to the front.
    showAgain(openFrame.value, isWanted);

    // Nothing has to be opened.
    return;
  }

  // Read the size.
  const { width, height } = WINDOW_SIZES[request.view];

  // Look for the place of the last time.
  const place = choosePlace(label);

  // Leave the main window visible.
  const offset = FIRST_OFFSET + windowFrames.length * OFFSET_STEP;

  // The frame loads the page of the window.
  const windowFrame = createElement("iframe", {
    className: "preview-window",
    attributes: { name: label, src: createWindowAddress(request), width: String(width), height: String(height), "data-window": label, allow: "autoplay; clipboard-write" },
  });

  // Place the window beside the buddy list.
  windowFrame.style.left = `${place.isPresent ? place.value.left : request.view === "main" ? FIRST_OFFSET : MAIN_WINDOW_SPACE + offset}${PIXELS}`;

  // Place it below the title of the window before.
  windowFrame.style.top = `${place.isPresent ? place.value.top : offset}${PIXELS}`;

  // Put it on the desktop.
  document.body.append(windowFrame);

  // Put it in front of the others.
  raiseWindow(windowFrame);
}

/**
 * Finds the window that sent a message.
 *
 * @param messageEvent The message.
 * @returns The window, or an absent value.
 */
function findSender(messageEvent: MessageEvent<PreviewMessage>): Optional<HTMLIFrameElement> {

  // Compare the pages inside of the frames.
  return findFirst(windowFrames, (windowFrame) => windowFrame.contentWindow === messageEvent.source);
}

/**
 * Carries out what a window asks for.
 *
 * @param windowFrame The window.
 * @param message What it asks for.
 * @returns Nothing.
 */
function processMessage(windowFrame: HTMLIFrameElement, message: PreviewMessage): void {

  // Each message has its own consequence.
  switch (message.kind) {
    case "open-window":
      openWindow(message.request, message.isWanted);
      break;
    case "close-window":
      removeFromList(windowFrame);
      windowFrame.remove();
      break;
    case "minimize-window":
      windowFrame.hidden = true;
      break;
    case "scale-window":
      windowFrame.style.scale = String(message.scale);
      break;
    case "name-window":
      windowFrame.title = message.title;
      break;
    case "drag-window":
      raiseWindow(windowFrame);
      windowFrame.style.left = `${windowFrame.offsetLeft + message.horizontalDistance}${PIXELS}`;
      windowFrame.style.top = `${windowFrame.offsetTop + message.verticalDistance}${PIXELS}`;
      keepPlace(windowFrame.name, { left: windowFrame.offsetLeft, top: windowFrame.offsetTop, width: windowFrame.offsetWidth, height: windowFrame.offsetHeight });
      break;
  }
}

// Listen to the windows.
addEventListener("message", (messageEvent: MessageEvent<PreviewMessage>) => {

  // Other pages cannot move windows.
  if (messageEvent.origin === location.origin) {

    // Find the window.
    const windowFrame = findSender(messageEvent);

    // A closed window has nothing to say.
    if (windowFrame.isPresent) {

      // Do what it asks for.
      processMessage(windowFrame.value, messageEvent.data);
    }
  }
});

// The desktop has a day and a night too.
followTheme();

// Start with the sign-on.
openWindow({ view: "main", screenName: "" }, true);
