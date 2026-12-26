/**
 * Opens, moves and closes windows.
 */

// The native windows.
import { readElement } from "@incordex/primitives";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow, WebviewWindow } from "@tauri-apps/api/webviewWindow";
import { getAllWindows, getCurrentWindow, UserAttentionType, type Window as NativeWindow } from "@tauri-apps/api/window";
import { readFaceColor } from "./theme.ts";
import { createWindowAddress, createWindowLabel, WINDOW_SIZES, type WindowRequest } from "./window-catalog.ts";

/** The number of elements in an empty list. */
const NO_WINDOWS = 0;

/** The position of the only element. */
const FIRST_POSITION = 0;

/** Asks the desktop of the preview to open a window. */
interface OpenWindowMessage {

  /** Identifies this message. */
  readonly kind: "open-window";

  /** The window. */
  readonly request: WindowRequest;

  /** Whether the person asked for the window. A window that opens by itself stays behind. */
  readonly isWanted: boolean;
}

/** Asks the desktop of the preview to close or hide this window. */
interface LeaveWindowMessage {

  /** Identifies this message. */
  readonly kind: "close-window" | "minimize-window";
}

/** Tells the desktop of the preview the name of this window. */
interface NameWindowMessage {

  /** Identifies this message. */
  readonly kind: "name-window";

  /** The name. */
  readonly title: string;
}

/** Asks the desktop of the preview to move this window. */
interface DragWindowMessage {

  /** Identifies this message. */
  readonly kind: "drag-window";

  /** How far to the right, in pixels. */
  readonly horizontalDistance: number;

  /** How far down, in pixels. */
  readonly verticalDistance: number;
}

/** What a page of the preview tells the desktop around it. */
export type PreviewMessage = OpenWindowMessage | LeaveWindowMessage | NameWindowMessage | DragWindowMessage;

/** What a window can do with itself and with others. */
export interface WindowHost {

  /** Opens a window, or brings it to the front. */
  readonly openWindow: (request: WindowRequest) => void;

  /** Opens a window without taking the keyboard away from the person. An open window stays where it is. */
  readonly openQuietly: (request: WindowRequest) => void;

  /** Opens a window, and closes this one afterwards. */
  readonly replaceWindow: (request: WindowRequest) => void;

  /** Shows this window for the first time, in the color of the theme. */
  readonly revealWindow: () => void;

  /** Closes this window. */
  readonly closeWindow: () => void;

  /** Hides this window until it is needed again. */
  readonly minimizeWindow: () => void;

  /** Makes this window as large as the screen, or small again. */
  readonly toggleSize: () => void;

  /** Names this window for the task bar. */
  readonly nameWindow: (title: string) => void;

  /** Asks for attention when somebody wrote. */
  readonly requestAttention: () => void;

  /** Lets people move the window with a part of it. */
  readonly makeDraggable: (handle: HTMLElement) => void;
}

/**
 * Reports a problem of the native windows.
 *
 * @param failure The problem.
 * @returns Nothing.
 */
function reportFailure(failure: unknown): void {

  // A window that does not move is not worth a message for people.
  console.error(failure);
}

/**
 * Waits for the native system, and reports a problem without stopping the window.
 *
 * @param nativeWork The work of the native system.
 * @returns Nothing.
 */
function waitForNative(nativeWork: Promise<unknown>): void {

  // The person can simply try again.
  nativeWork.catch(reportFailure);
}

/**
 * Selects the open windows with a certain name.
 *
 * @param openWindows All open windows.
 * @param label The name.
 * @returns A list with the window, or an empty list.
 */
function selectWindow(openWindows: readonly NativeWindow[], label: string): readonly NativeWindow[] {

  // Names never repeat.
  return openWindows.filter((openWindow) => openWindow.label === label);
}

/**
 * Creates a native window.
 *
 * @param label The name of the window.
 * @param request The window.
 * @param isWanted Whether the person asked for the window, so that it may take the keyboard.
 * @returns A promise that resolves when the window exists.
 */
function createNativeWindow(label: string, request: WindowRequest, isWanted: boolean): Promise<void> {

  // Read the size.
  const { width, height, isResizable } = WINDOW_SIZES[request.view];

  // Every window draws its own frame, as it was at the time.
  const newWindow = new WebviewWindow(label, { url: createWindowAddress(request), title: "Chatten", width, height, resizable: isResizable, decorations: false, focus: isWanted, backgroundColor: readFaceColor() });

  // The native side reports both outcomes with an event.
  return new Promise((resolve, reject) => {

    // The window exists.
    waitForNative(newWindow.once("tauri://created", () => resolve()));

    // The window does not exist.
    waitForNative(newWindow.once("tauri://error", (errorEvent) => reject(new Error(String(errorEvent.payload)))));
  });
}

/**
 * Opens a native window, or brings it to the front.
 *
 * @param request The window.
 * @param isWanted Whether the person asked for the window. Otherwise, an open window stays where it is.
 * @returns A promise that resolves when the window is on its way.
 */
async function openNativeWindow(request: WindowRequest, isWanted: boolean): Promise<void> {

  // Each window has a name of its own.
  const label = createWindowLabel(request);

  // Look for an open window.
  const matchingWindows = selectWindow(await getAllWindows(), label);

  // Open a new window only when there is none.
  if (matchingWindows.length === NO_WINDOWS) {

    // Create it.
    await createNativeWindow(label, request, isWanted);
  } else if (isWanted) {

    // Show the open one.
    await raiseNativeWindow(readElement(matchingWindows, FIRST_POSITION));
  }
}

/**
 * Opens a native window, and closes this one afterwards.
 *
 * @param request The window.
 * @returns A promise that resolves when this window is on its way out.
 */
async function replaceNativeWindow(request: WindowRequest): Promise<void> {

  // A window that closes takes its unfinished work with it, so wait for the new one.
  await openNativeWindow(request, true);

  // Nobody needs this window any more.
  await getCurrentWindow().close();
}

/**
 * Brings a native window to the front.
 *
 * @param openWindow The window.
 * @returns A promise that resolves when the window is in front.
 */
async function raiseNativeWindow(openWindow: NativeWindow): Promise<void> {

  // It can be hidden.
  await openWindow.unminimize();

  // Give it the keyboard.
  await openWindow.setFocus();
}

/**
 * Shows this native window for the first time.
 *
 * @returns A promise that resolves when the window is visible.
 */
async function revealNativeWindow(): Promise<void> {

  // Paint the empty window first, so that nothing flashes.
  await getCurrentWebviewWindow().setBackgroundColor(readFaceColor());

  // Show it.
  await getCurrentWindow().show();
}

/**
 * Works with native windows.
 *
 * @returns The host.
 */
function createNativeHost(): WindowHost {

  // This page belongs to one window.
  const ownWindow = getCurrentWindow();

  // Each function passes the work on.
  return {
    openWindow: (request) => waitForNative(openNativeWindow(request, true)),
    openQuietly: (request) => waitForNative(openNativeWindow(request, false)),
    replaceWindow: (request) => waitForNative(replaceNativeWindow(request)),
    revealWindow: () => waitForNative(revealNativeWindow()),
    closeWindow: () => waitForNative(ownWindow.close()),
    minimizeWindow: () => waitForNative(ownWindow.minimize()),
    toggleSize: () => waitForNative(ownWindow.toggleMaximize()),
    nameWindow: (title) => waitForNative(ownWindow.setTitle(title)),
    requestAttention: () => waitForNative(ownWindow.requestUserAttention(UserAttentionType.Informational)),
    makeDraggable: (handle) => {

      // The system moves the window from here on.
      handle.addEventListener("pointerdown", () => waitForNative(ownWindow.startDragging()));
    },
  };
}

/**
 * Tells something to the desktop of the preview.
 *
 * @param message The message.
 * @returns Nothing.
 */
function tellDesktop(message: PreviewMessage): void {

  // The desktop has the same origin.
  parent.postMessage(message, location.origin);
}

/**
 * Lets people move a window of the preview.
 *
 * @param handle The part of the window that is held.
 * @returns Nothing.
 */
function makePreviewDraggable(handle: HTMLElement): void {

  // Hold the window.
  handle.addEventListener("pointerdown", (pointerEvent) => handle.setPointerCapture(pointerEvent.pointerId));

  // Move it with the mouse.
  handle.addEventListener("pointermove", (pointerEvent) => {

    // Only a held window moves.
    if (handle.hasPointerCapture(pointerEvent.pointerId)) {

      // The desktop moves the frame.
      tellDesktop({ kind: "drag-window", horizontalDistance: pointerEvent.movementX, verticalDistance: pointerEvent.movementY });
    }
  });
}

/**
 * Works with the windows of the preview.
 *
 * @returns The host.
 */
function createPreviewHost(): WindowHost {

  // The desktop around this page does the work.
  return {
    openWindow: (request) => tellDesktop({ kind: "open-window", request, isWanted: true }),
    openQuietly: (request) => tellDesktop({ kind: "open-window", request, isWanted: false }),
    replaceWindow: (request) => {

      // The desktop opens the new window first.
      tellDesktop({ kind: "open-window", request, isWanted: true });

      // It outlives this one.
      tellDesktop({ kind: "close-window" });
    },
    revealWindow: () => {

      // The frames of the preview are always visible.
    },
    closeWindow: () => tellDesktop({ kind: "close-window" }),
    minimizeWindow: () => tellDesktop({ kind: "minimize-window" }),
    toggleSize: () => {

      // The preview has only one size for each window.
    },
    nameWindow: (title) => tellDesktop({ kind: "name-window", title }),
    requestAttention: () => {

      // The preview has no task bar that could blink.
    },
    makeDraggable: makePreviewDraggable,
  };
}

/**
 * Finds out where this page runs.
 *
 * @returns The fitting host.
 */
export function createWindowHost(): WindowHost {

  // The preview runs in an ordinary browser.
  return isTauri() ? createNativeHost() : createPreviewHost();
}
