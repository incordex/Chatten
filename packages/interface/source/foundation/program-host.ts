/**
 * What only the whole program can do: stay in the tray, notify the person, and quit.
 */

// The native system.
import { defaultWindowIcon } from "@tauri-apps/api/app";
import { isTauri } from "@tauri-apps/api/core";
import { Image } from "@tauri-apps/api/image";
import { Menu } from "@tauri-apps/api/menu";
import { TrayIcon, type TrayIconEvent } from "@tauri-apps/api/tray";
import { type CloseRequestedEvent, getAllWindows, getCurrentWindow, type Window as NativeWindow } from "@tauri-apps/api/window";
import { isPermissionGranted, requestPermission, sendNotification } from "@tauri-apps/plugin-notification";

/** The text under the mouse. */
const TRAY_HINT = "Chatten";

/** What happens when somebody closes the buddy list. */
export type CloseDecision = "close" | "hide" | "wait";

/** What a window can do with the whole program. */
export interface ProgramHost {

  /** Puts an icon into the tray, and asks before the window closes. Without a tray, nobody is asked and the window closes. */
  readonly stayInTray: (decide: () => CloseDecision) => void;

  /** Hides this window until it is opened from the tray. */
  readonly hideWindow: () => void;

  /** Shows a notification of the system, unless the person looks at Chatten already. */
  readonly notifyPerson: (title: string, text: string) => void;

  /** Ends the program. */
  readonly quitProgram: () => void;
}

/**
 * Waits for the native system, and reports a problem without stopping the window.
 *
 * @param nativeWork The work of the native system.
 * @returns Nothing.
 */
function waitForNative(nativeWork: Promise<unknown>): void {

  // Chatten also works without a tray and without notifications.
  nativeWork.catch((failure: unknown) => console.error(failure));
}

/**
 * Brings this window back.
 *
 * @returns A promise that resolves when the window is in front.
 */
async function showThisWindow(): Promise<void> {

  // The tray belongs to the window that created it.
  const ownWindow = getCurrentWindow();

  // It can be hidden.
  await ownWindow.show();

  // It can be in the task bar.
  await ownWindow.unminimize();

  // Give it the keyboard.
  await ownWindow.setFocus();
}

/**
 * Lists the icons of the program.
 *
 * @returns A list with one icon. It is empty when the program was built without one.
 */
async function listProgramIcons(): Promise<readonly Image[]> {

  // The native function can come back with nothing.
  return [await defaultWindowIcon()].filter((icon) => icon instanceof Image);
}

/**
 * Gives the tray its picture.
 *
 * @param trayIcon The place in the tray.
 * @param icons The icons of the program.
 * @returns A promise that resolves when the picture is visible.
 */
async function drawTrayIcon(trayIcon: TrayIcon, icons: readonly Image[]): Promise<void> {

  // There is at most one.
  await Promise.all(icons.map((icon) => trayIcon.setIcon(icon)));
}

/**
 * Reacts to the mouse on the tray.
 *
 * @param trayEvent What the mouse did.
 * @returns Nothing.
 */
function handleTrayEvent(trayEvent: TrayIconEvent): void {

  // The right button opens the menu.
  if (trayEvent.type === "Click" && trayEvent.button === "Left" && trayEvent.buttonState === "Up") {

    // Bring the buddy list back.
    waitForNative(showThisWindow());
  }
}

/**
 * Puts an icon into the tray.
 *
 * @returns A promise that resolves when the icon is there.
 */
async function createTray(): Promise<void> {

  // Some systems only show the menu and report no clicks.
  const menu = await Menu.new({
    items: [
      { text: "Open Chatten", action: () => waitForNative(showThisWindow()) },
      { text: "Quit Chatten", action: () => waitForNative(getCurrentWindow().destroy()) },
    ],
  });

  // Put everything into the tray.
  const trayIcon = await TrayIcon.new({ tooltip: TRAY_HINT, menu, showMenuOnLeftClick: false, action: handleTrayEvent });

  // Show the kitten.
  await drawTrayIcon(trayIcon, await listProgramIcons());
}

/**
 * Puts an icon into the tray, and asks before this window closes.
 *
 * @param decide Tells what to do when somebody closes the window.
 * @returns A promise that resolves when everything is ready.
 */
async function stayInNativeTray(decide: () => CloseDecision): Promise<void> {

  // Without the icon, a hidden window could never come back, so a problem here has to stop the rest.
  await createTray();

  // From now on, somebody decides.
  await getCurrentWindow().onCloseRequested((closeEvent: CloseRequestedEvent) => {

    // Ask for the decision.
    const decision = decide();

    // Every other decision keeps the window.
    if (decision !== "close") {

      // Do not close it.
      closeEvent.preventDefault();
    }

    // The program goes on without a window.
    if (decision === "hide") {

      // Hide it.
      waitForNative(getCurrentWindow().hide());
    }
  });
}

/**
 * Asks windows whether they have the keyboard.
 *
 * @param openWindows The windows.
 * @returns A promise of all answers.
 */
function readFocusStates(openWindows: readonly NativeWindow[]): Promise<readonly boolean[]> {

  // Ask all of them at the same time.
  return Promise.all(openWindows.map((openWindow) => openWindow.isFocused()));
}

/**
 * Tells whether the person looks at Chatten.
 *
 * @returns A promise of true when one of the windows has the keyboard.
 */
async function isChattenInFront(): Promise<boolean> {

  // One window is enough.
  return (await readFocusStates(await getAllWindows())).includes(true);
}

/**
 * Shows a notification of the system.
 *
 * @param title The first line.
 * @param text The second line.
 * @returns A promise that resolves when the system has the notification.
 */
async function notifyNatively(title: string, text: string): Promise<void> {

  // Nobody needs a notification about something on the screen. Some systems ask the person first.
  if (!(await isChattenInFront()) && ((await isPermissionGranted()) || (await requestPermission()) === "granted")) {

    // The system decides where it appears.
    sendNotification({ title, body: text });
  }
}

/**
 * Works with the native program.
 *
 * @returns The host.
 */
function createNativeProgram(): ProgramHost {

  // Each function passes the work on.
  return {
    stayInTray: (decide) => waitForNative(stayInNativeTray(decide)),
    hideWindow: () => waitForNative(getCurrentWindow().hide()),
    notifyPerson: (title, text) => waitForNative(notifyNatively(title, text)),
    quitProgram: () => waitForNative(getCurrentWindow().destroy()),
  };
}

/**
 * Does nothing, because the preview in the browser is no program of its own.
 *
 * @returns Nothing.
 */
function ignoreInPreview(): void {

  // The preview has no tray, no notifications and no end.
}

/**
 * Finds out where this page runs.
 *
 * @returns The fitting host.
 */
export function createProgramHost(): ProgramHost {

  // The preview runs in an ordinary browser.
  return isTauri() ? createNativeProgram() : { stayInTray: ignoreInPreview, hideWindow: ignoreInPreview, notifyPerson: ignoreInPreview, quitProgram: ignoreInPreview };
}
