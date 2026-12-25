/**
 * The frame of every window: a title bar with buttons, as it looked in the late nineties.
 */

// The elements and the window itself.
import { createButton, createDrawing, createElement } from "../foundation/elements.ts";
import type { WindowHost } from "../foundation/window-host.ts";
import { KITTEN_DRAWING } from "./drawings.ts";

/** The sign on the button that hides the window. */
const MINIMIZE_DRAWING = `<svg viewBox="0 0 8 8"><path d="M1 6h5v1.500H1z"/></svg>`;

/** The sign on the button that makes the window large. */
const MAXIMIZE_DRAWING = `<svg viewBox="0 0 8 8"><path d="M0 0h8v8H0zM1 2v5h6V2z" fill-rule="evenodd"/></svg>`;

/** The sign on the button that closes the window. */
const CLOSE_DRAWING = `<svg viewBox="0 0 8 8"><path d="m.500 0 3.500 3L7.500 0H8v.800L5 4l3 3v1h-.800L4 5 1 8H0V7l3-3L0 1V0z"/></svg>`;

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
        createButton({ className: "title-button", identifier: "minimize-button", hint: "Minimize" }, host.minimizeWindow, [createDrawing(MINIMIZE_DRAWING, "title-sign")]),
        createButton({ className: "title-button", identifier: "maximize-button", hint: "Maximize" }, host.toggleSize, [createDrawing(MAXIMIZE_DRAWING, "title-sign")]),
      ];

  // The close button stands a little apart.
  return [...sizeButtons, createButton({ className: "title-button close-button", identifier: "close-button", hint: "Close" }, host.closeWindow, [createDrawing(CLOSE_DRAWING, "title-sign")])];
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
