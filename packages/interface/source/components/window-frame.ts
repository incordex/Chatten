/**
 * The frame of every window: a title bar with buttons, in the places where the late nineties had them.
 */

// The elements and the window itself.
import { clickFirst } from "../foundation/element-lists.ts";
import { createButton, createDrawing, createElement } from "../foundation/elements.ts";
import { translate } from "../foundation/language.ts";
import type { WindowHost } from "../foundation/window-host.ts";
import { KITTEN_DRAWING } from "./drawings.ts";

/** The sign on the button that hides the window. */
const MINIMIZE_DRAWING = `<svg viewBox="0 0 10 10"><path d="M1 5h8" fill="none" stroke="currentColor" stroke-width="1.100" stroke-linecap="round"/></svg>`;

/** The sign on the button that makes the window large. */
const MAXIMIZE_DRAWING = `<svg viewBox="0 0 10 10"><rect x="1.500" y="1.500" width="7" height="7" rx="1" fill="none" stroke="currentColor" stroke-width="1.100" stroke-linecap="round"/></svg>`;

/** The sign on the button that closes the window. */
const CLOSE_DRAWING = `<svg viewBox="0 0 10 10"><path d="m1.500 1.500 7 7m0-7-7 7" fill="none" stroke="currentColor" stroke-width="1.100" stroke-linecap="round"/></svg>`;

/** Finds the button that Enter presses, which is the first one below a dialog. */
const DEFAULT_BUTTON_SELECTOR = "#window-content > .button-row > .text-button:not([hidden])";

/** A frame whose title can change. */
export interface WindowFrame {

  /** Changes the title. */
  readonly changeTitle: (title: string) => void;

  /** Replaces the content of the window. */
  readonly replaceContent: (content: readonly Node[]) => void;
}

/**
 * Creates the buttons of the title bar.
 *
 * @param host The window.
 * @param isDialog Whether the window can only be closed.
 * @returns The buttons.
 */
function createTitleButtons(host: WindowHost, isDialog: boolean): readonly HTMLElement[] {

  // Dialogs have only one button.
  const sizeButtons = isDialog
    ? []
    : [
        createButton({ className: "title-button", identifier: "minimize-button", hint: translate("Minimize") }, host.minimizeWindow, [createDrawing(MINIMIZE_DRAWING, "title-sign")]),
        createButton({ className: "title-button", identifier: "maximize-button", hint: translate("Maximize") }, host.toggleSize, [createDrawing(MAXIMIZE_DRAWING, "title-sign")]),
      ];

  // The close button stands a little apart.
  return [...sizeButtons, createButton({ className: "title-button close-button", identifier: "close-button", hint: translate("Close") }, host.closeWindow, [createDrawing(CLOSE_DRAWING, "title-sign")])];
}

/**
 * Lets Escape close a dialog, and lets Enter press its first button.
 *
 * @param host The window.
 * @param keyboardEvent The key.
 * @returns Nothing.
 */
function handleDialogKey(host: WindowHost, keyboardEvent: KeyboardEvent): void {

  // Leave without a change.
  if (keyboardEvent.key === "Escape") {

    // Close the window.
    host.closeWindow();
  }

  // Enter means something else in a longer text and on a button.
  if (keyboardEvent.key === "Enter" && !keyboardEvent.isComposing && keyboardEvent.target instanceof HTMLInputElement) {

    // The first button goes on.
    clickFirst(document.querySelectorAll<HTMLButtonElement>(DEFAULT_BUTTON_SELECTOR));
  }
}

/**
 * Draws the frame of this window.
 *
 * @param host The window.
 * @param isDialog Whether the window can only be closed.
 * @returns The frame.
 */
export function createWindowFrame(host: WindowHost, isDialog: boolean): WindowFrame {

  // The title changes with the content.
  const titleText = createElement("span", { className: "title-text", identifier: "window-title" });

  // The title is also the handle.
  const titleHandle = createElement("div", { className: "title-handle", identifier: "window-handle" }, [createDrawing(KITTEN_DRAWING, "title-icon"), titleText]);

  // Let people move the window.
  host.makeDraggable(titleHandle);

  // The content fills the rest.
  const contentElement = createElement("main", { className: "window-content", identifier: "window-content" });

  // Build the window.
  document.body.replaceChildren(
    createElement("div", { className: "window-frame", identifier: "window-frame" }, [
      createElement("header", { className: "title-bar", identifier: "title-bar" }, [titleHandle, ...createTitleButtons(host, isDialog)]),
      contentElement,
    ]),
  );

  // The keyboard can finish a dialog.
  if (isDialog) {

    // Listen to the whole window.
    document.body.onkeydown = (keyboardEvent) => handleDialogKey(host, keyboardEvent);
  }

  // Hand out what the window needs.
  return {
    changeTitle: (title) => {

      // Show the title in the frame.
      titleText.textContent = title;

      // Show it in the task bar.
      host.nameWindow(title);
    },
    replaceContent: (content) => contentElement.replaceChildren(...content),
  };
}
