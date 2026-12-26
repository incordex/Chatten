/**
 * Opens, moves and closes windows.
 */

// The native windows.
import { ABSENT, type Optional, readElement } from "@incordex/primitives";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow, WebviewWindow } from "@tauri-apps/api/webviewWindow";
import { LogicalPosition, LogicalSize } from "@tauri-apps/api/dpi";
import { availableMonitors, getAllWindows, getCurrentWindow, type Monitor, UserAttentionType, type Window as NativeWindow } from "@tauri-apps/api/window";
import { clearTimers } from "./element-lists.ts";
import { readScale } from "./look.ts";
import { listAtEdge } from "./preferences.ts";
import { readFaceColor } from "./theme.ts";
import { createWindowAddress, createWindowLabel, WINDOW_SIZES, type WindowRequest } from "./window-catalog.ts";
import { choosePlace, fitSize, isReachable, keepPlace, snapToEdge, type WindowPlace } from "./window-places.ts";

/** Everything has its usual size. */
const STANDARD_SCALE = 1;

/** The number of elements in an empty list. */
const NO_WINDOWS = 0;

/** The name of the window that opens together with the program. */
const FIRST_WINDOW = "main";

/** A window that has not moved for this long rests. */
const PLACE_PAUSE_IN_MILLISECONDS = 400;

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

/** Asks the desktop of the preview to make this window larger or smaller. */
interface ScaleWindowMessage {

  /** Identifies this message. */
  readonly kind: "scale-window";

  /** How much larger than usual everything is. */
  readonly scale: number;
}

/** What a page of the preview tells the desktop around it. */
export type PreviewMessage = OpenWindowMessage | ScaleWindowMessage | LeaveWindowMessage | NameWindowMessage | DragWindowMessage;

/** What a window can do with itself and with others. */
export interface WindowHost {

  /** Opens a window, or brings it to the front. */
  readonly openWindow: (request: WindowRequest) => void;

  /** Opens a window without taking the keyboard away from the person. An open window stays where it is. */
  readonly openQuietly: (request: WindowRequest) => void;

  /** Opens a window, and closes this one afterwards. */
  readonly replaceWindow: (request: WindowRequest) => void;

  /** Prepares this window and shows it for the first time, in the color of the theme. A window that starts in the tray stays hidden. */
  readonly revealWindow: (isVisible: boolean) => void;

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

  /** Makes everything in this window larger or smaller, together with the window. */
  readonly scaleWindow: (scale: number) => void;

  /** Keeps this window in front of all other programs, or ends that. */
  readonly keepInFront: (isInFront: boolean) => void;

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
 * Describes a screen like a window.
 *
 * @param monitor The screen.
 * @returns Its place in the units of the style sheet.
 */
function describeScreen(monitor: Monitor): WindowPlace {

  // The system counts the dots of the screen.
  const position = monitor.position.toLogical(monitor.scaleFactor);

  // The size has the same unit.
  const size = monitor.size.toLogical(monitor.scaleFactor);

  // Return the place.
  return { left: position.x, top: position.y, width: size.width, height: size.height };
}

/**
 * Describes the part of a screen that is not covered by the task bar.
 *
 * @param monitor The screen.
 * @returns Its place in the units of the style sheet.
 */
function describeWorkArea(monitor: Monitor): WindowPlace {

  // The system counts the dots of the screen.
  const position = monitor.workArea.position.toLogical(monitor.scaleFactor);

  // The size has the same unit.
  const size = monitor.workArea.size.toLogical(monitor.scaleFactor);

  // Return the place.
  return { left: position.x, top: position.y, width: size.width, height: size.height };
}

/**
 * Lists the free parts of all screens.
 *
 * @param monitors The screens.
 * @returns The places.
 */
function describeWorkAreas(monitors: readonly Monitor[]): readonly WindowPlace[] {

  // Describe each of them.
  return monitors.map(describeWorkArea);
}

/**
 * Lists the places of all screens.
 *
 * @param monitors The screens.
 * @returns The places.
 */
function describeScreens(monitors: readonly Monitor[]): readonly WindowPlace[] {

  // Describe each of them.
  return monitors.map(describeScreen);
}

/**
 * Finds the place of a window, unless its screen is gone.
 *
 * @param label The name of the window.
 * @returns The place, or an absent value when the system decides.
 */
async function findReachablePlace(label: string): Promise<Optional<WindowPlace>> {

  // Read what is remembered.
  const place = choosePlace(label);

  // Ask for the screens only when that is necessary.
  return place.isPresent && isReachable(place.value, describeScreens(await availableMonitors())) ? place : ABSENT;
}

/**
 * Remembers where this window is.
 *
 * @returns A promise that resolves afterwards.
 */
async function keepNativePlace(): Promise<void> {

  // This page belongs to one window.
  const ownWindow = getCurrentWindow();

  // A large or hidden window says nothing about its usual place.
  if ((await ownWindow.isMaximized()) || (await ownWindow.isMinimized()) || !(await ownWindow.isVisible())) {

    // Keep the earlier place.
    return;
  }

  // The system counts the dots of the screen.
  const scaleFactor = await ownWindow.scaleFactor();

  // Read the position.
  const position = (await ownWindow.outerPosition()).toLogical(scaleFactor);

  // Read the size.
  const size = (await ownWindow.innerSize()).toLogical(scaleFactor);

  // This is where the person has put the window.
  const restingPlace: WindowPlace = { left: position.x, top: position.y, width: size.width, height: size.height };

  // Only the buddy list sticks to the edge.
  const nextPlace = ownWindow.label === FIRST_WINDOW && listAtEdge.read() === "on" ? snapToEdge(restingPlace, describeWorkAreas(await availableMonitors())) : restingPlace;

  // Most windows are not close to an edge.
  if (nextPlace.left !== restingPlace.left || nextPlace.top !== restingPlace.top) {

    // Move the last few dots.
    await ownWindow.setPosition(new LogicalPosition(nextPlace.left, nextPlace.top));
  }

  // Remember both.
  keepPlace(ownWindow.label, nextPlace);
}

/**
 * Remembers every new place of this window.
 *
 * @returns A promise that resolves when the window is watched.
 */
async function watchNativePlace(): Promise<void> {

  // A moving window reports many places.
  const placeTimers = new Set<number>();

  /**
   * Waits until the window rests.
   *
   * @returns Nothing.
   */
  function noteMove(): void {

    // Start again after each movement.
    clearTimers(placeTimers);

    // Write only the last place.
    placeTimers.add(window.setTimeout(() => waitForNative(keepNativePlace()), PLACE_PAUSE_IN_MILLISECONDS));
  }

  // The person moves the window.
  await getCurrentWindow().onMoved(noteMove);

  // The person changes the size.
  await getCurrentWindow().onResized(noteMove);
}

/**
 * Writes a position in the way that the native side expects.
 *
 * @param place The place.
 * @returns The position.
 */
function nameCoordinates(place: WindowPlace): Readonly<Record<string, number>> {

  // The names come from Tauri.
  return Object.fromEntries([
    ["x", place.left],
    ["y", place.top],
  ]);
}

/**
 * Creates a native window.
 *
 * @param label The name of the window.
 * @param request The window.
 * @param isWanted Whether the person asked for the window, so that it may take the keyboard.
 * @returns A promise that resolves when the window exists.
 */
async function createNativeWindow(label: string, request: WindowRequest, isWanted: boolean): Promise<void> {

  // Read the size.
  const { width, height, isResizable } = WINDOW_SIZES[request.view];

  // Large words need large windows.
  const scale = readScale();

  // The buttons at the bottom must stay visible.
  const [fittingWidth, fittingHeight] = fitSize(width * scale, height * scale, describeWorkAreas(await availableMonitors()));

  // Look for the place of the last time.
  const place = await findReachablePlace(label);

  // A window of a fixed size keeps only its place.
  const placeOptions = place.isPresent ? { ...nameCoordinates(place.value), ...(isResizable ? { width: place.value.width, height: place.value.height } : {}) } : {};

  // Every window draws its own frame, as it was at the time.
  const newWindow = new WebviewWindow(label, { url: createWindowAddress(request), title: "Chatten", width: fittingWidth, height: fittingHeight, resizable: isResizable, decorations: false, dragDropEnabled: false, focus: isWanted, backgroundColor: readFaceColor(), ...placeOptions });

  // The native side reports both outcomes with an event.
  await new Promise<void>((resolve, reject) => {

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

  // It can be hidden in the tray.
  await openWindow.show();

  // It can be in the task bar.
  await openWindow.unminimize();

  // Give it the keyboard.
  await openWindow.setFocus();
}

/**
 * Moves this window to its last place.
 *
 * @returns A promise that resolves when the window is there.
 */
async function returnToPlace(): Promise<void> {

  // Look for the place.
  const place = await findReachablePlace(FIRST_WINDOW);

  // The very first time, only the size of the words matters.
  if (!place.isPresent) {

    // Read the usual size.
    const { width, height } = WINDOW_SIZES.main;

    // Make room for large words.
    await getCurrentWindow().setSize(new LogicalSize(...fitSize(width * readScale(), height * readScale(), describeWorkAreas(await availableMonitors()))));
  } else {

    // Change the size first, because some systems move windows that do not fit.
    await getCurrentWindow().setSize(new LogicalSize(place.value.width, place.value.height));

    // Move the window.
    await getCurrentWindow().setPosition(new LogicalPosition(place.value.left, place.value.top));
  }
}

/** How large everything in this window is right now. A window opens in the size that fits to the setting. */
const shownScales = new Set<number>([readScale()]);

/**
 * Makes everything in this native window larger or smaller.
 *
 * @param scale How much larger than usual everything is.
 * @returns A promise that resolves when the size is right.
 */
async function scaleNativeWindow(scale: number): Promise<void> {

  // Nothing has to change most of the time.
  if (shownScales.has(scale)) {

    // Leave the window alone.
    return;
  }

  // Read the present size.
  const [presentScale = STANDARD_SCALE] = shownScales;

  // Remember the new one before the system has time for other work.
  shownScales.clear();

  // There is always one.
  shownScales.add(scale);

  // The page grows inside of the window.
  await getCurrentWebviewWindow().setZoom(scale);

  // Read the size of the window.
  const size = (await getCurrentWindow().innerSize()).toLogical(await getCurrentWindow().scaleFactor());

  // The window grows with its page.
  await getCurrentWindow().setSize(new LogicalSize(...fitSize((size.width * scale) / presentScale, (size.height * scale) / presentScale, describeWorkAreas(await availableMonitors()))));
}

/**
 * Prepares the size of a window that has just opened.
 *
 * @returns A promise that resolves when the page has the right size.
 */
async function prepareScale(): Promise<void> {

  // Read the setting.
  const scale = readScale();

  // The window has the right size already, so only the page changes.
  shownScales.clear();

  // Remember it.
  shownScales.add(scale);

  // Most people keep the usual size.
  if (scale !== STANDARD_SCALE) {

    // Change the page.
    await getCurrentWebviewWindow().setZoom(scale);
  }
}

/**
 * Shows this native window for the first time.
 *
 * @param isVisible Whether the person sees the window. Otherwise, it waits in the tray.
 * @returns A promise that resolves when the window is visible.
 */
async function revealNativeWindow(isVisible: boolean): Promise<void> {

  // Large words come first.
  await prepareScale();

  // The first window exists before its page, so it moves now. All others opened in the right place.
  if (getCurrentWindow().label === FIRST_WINDOW) {

    // Go back to the last place.
    await returnToPlace();
  }

  // Remember where the window goes.
  await watchNativePlace();

  // Paint the empty window first, so that nothing flashes.
  await getCurrentWebviewWindow().setBackgroundColor(readFaceColor());

  // The first window can start in the tray.
  if (isVisible) {

    // Show it.
    await getCurrentWindow().show();
  }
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
    revealWindow: (isVisible) => waitForNative(revealNativeWindow(isVisible)),
    scaleWindow: (scale) => waitForNative(scaleNativeWindow(scale)),
    keepInFront: (isInFront) => waitForNative(ownWindow.setAlwaysOnTop(isInFront)),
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
    scaleWindow: (scale) => tellDesktop({ kind: "scale-window", scale }),
    keepInFront: () => {

      // There are no other programs in the preview.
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
