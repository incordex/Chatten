/**
 * What only the whole program can do: stay in the tray, notify the person, and quit.
 */

// The native system.
import { defaultWindowIcon } from "@tauri-apps/api/app";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Image } from "@tauri-apps/api/image";
import { Menu, type MenuItemOptions } from "@tauri-apps/api/menu";
import { TrayIcon, type TrayIconEvent } from "@tauri-apps/api/tray";
import { type CloseRequestedEvent, getAllWindows, getCurrentWindow, type Window as NativeWindow } from "@tauri-apps/api/window";
import { drawBadge } from "./badge.ts";
import { translate } from "./language.ts";

/** The text under the mouse. */
const TRAY_HINT = "Chatten";

/** The native part tells this when somebody clicks on a notification. */
const NOTIFICATION_EVENT = "notification-clicked";

/** An empty text. */
const NO_TEXT = "";

/** Nothing is new. */
const NOTHING = 0;

/** Names the icon in the tray. */
const TRAY_IDENTIFIER = "chatten-tray";

/** What happens when somebody closes the buddy list. */
export type CloseDecision = "close" | "hide" | "minimize" | "wait";

/** One line in the menu of the tray. */
export interface TrayEntry {

  /** What the line says. */
  readonly label: string;

  /** What happens after a click. */
  readonly handleClick: () => void;
}

/** What a window can do with the whole program. */
export interface ProgramHost {

  /** Puts an icon into the tray, and asks before the window closes. The question tells whether the icon is there. */
  readonly stayInTray: (decide: (isInTray: boolean) => CloseDecision, entries: readonly TrayEntry[]) => void;

  /** Shows on the icons how many messages are new. */
  readonly showUnreadCount: (unreadCount: number) => void;

  /** Calls a function with the buddy when somebody clicks on a notification. */
  readonly followNotifications: (handleClick: (screenName: string) => void) => void;

  /** Reads for how many seconds nobody has touched the mouse or the keyboard. It is zero where nobody can know. */
  readonly readIdleSeconds: () => Promise<number>;

  /** Hides this window until it is opened from the tray. */
  readonly hideWindow: () => void;

  /** Shows a notification of the system, unless the person looks at Chatten already. */
  readonly notifyPerson: (title: string, text: string, screenName: string) => void;

  /** Whether the system has a safe store for passwords. */
  readonly canKeepPasswords: boolean;

  /** Puts a password into the safe store. */
  readonly keepPassword: (screenName: string, password: string) => Promise<void>;

  /** Reads a password from the safe store. It is empty when there is none. */
  readonly readPassword: (screenName: string) => Promise<string>;

  /** Removes a password from the safe store. */
  readonly forgetPassword: (screenName: string) => Promise<void>;

  /** Whether Chatten can start together with the computer. */
  readonly canStartItself: boolean;

  /** Reads whether Chatten starts together with the computer. */
  readonly readSelfStart: () => Promise<boolean>;

  /** Changes whether Chatten starts together with the computer. */
  readonly changeSelfStart: (isStarting: boolean) => Promise<void>;

  /** Tells whether the computer has started Chatten, and not the person. */
  readonly wasStartedQuietly: () => Promise<boolean>;

  /** Draws all windows again, so that they speak the new language. The connection goes on. */
  readonly reloadWindows: () => void;

  /** Whether the computer can be kept awake. */
  readonly canKeepAwake: boolean;

  /** Keeps the computer awake, or lets it sleep again. */
  readonly keepAwake: (isAwake: boolean) => void;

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

/** The icon in the tray, once it is there. The list has at most one element. */
const trayIcons: TrayIcon[] = [];

/**
 * Turns lines into the form of the native menu.
 *
 * @param entries The lines.
 * @returns The lines of the native menu.
 */
function createTrayItems(entries: readonly TrayEntry[]): MenuItemOptions[] {

  // The order stays the same.
  return entries.map((entry) => ({ text: entry.label, action: entry.handleClick }));
}

/**
 * Puts an icon into the tray.
 *
 * @param entries The lines between "Open" and "Quit".
 * @returns A promise that resolves when the icon is there.
 */
async function createTray(entries: readonly TrayEntry[]): Promise<void> {

  // Some systems only show the menu and report no clicks.
  const menu = await Menu.new({
    items: [
      { text: translate("Open Chatten"), action: () => waitForNative(showThisWindow()) },
      ...createTrayItems(entries),
      { text: translate("Quit Chatten"), action: () => waitForNative(getCurrentWindow().destroy()) },
    ],
  });

  // A window that loads its page again must not leave a second icon behind.
  await TrayIcon.removeById(TRAY_IDENTIFIER).catch(ignoreInPreview);

  // Put everything into the tray.
  const trayIcon = await TrayIcon.new({ "id": TRAY_IDENTIFIER, tooltip: TRAY_HINT, menu, showMenuOnLeftClick: false, action: handleTrayEvent });

  // Show the kitten.
  await drawTrayIcon(trayIcon, await listProgramIcons());

  // The number of new messages changes it later.
  trayIcons.push(trayIcon);
}

/**
 * Puts the same pictures into all trays.
 *
 * @param icons The picture in a list.
 * @returns A promise that resolves when it is visible.
 */
async function drawTrayIcons(icons: readonly Image[]): Promise<void> {

  // There is at most one tray.
  await Promise.all(trayIcons.map((trayIcon) => drawTrayIcon(trayIcon, icons)));
}

/**
 * Draws the number of new messages onto icons.
 *
 * @param icons The icons.
 * @param unreadCount The number.
 * @returns A promise of the new icons.
 */
async function createBadgedIcons(icons: readonly Image[], unreadCount: number): Promise<readonly Image[]> {

  // There is at most one.
  return Promise.all(icons.map(async (icon) => {

    // Read how large the icon is.
    const { width, height } = await icon.size();

    // Draw on a copy.
    return Image.new(drawBadge(await icon.rgba(), width, height, unreadCount), width, height);
  }));
}

/**
 * Shows on the icons how many messages are new.
 *
 * @param unreadCount The number.
 * @returns A promise that resolves when it is visible.
 */
async function showNativeCount(unreadCount: number): Promise<void> {

  // Read the kitten.
  const icons = await listProgramIcons();

  // The kitten alone means that nothing is new.
  const badgedIcons = unreadCount === NOTHING ? icons : await createBadgedIcons(icons, unreadCount);

  // Change the tray.
  await drawTrayIcons(badgedIcons);

  // The task bar shows the same icon.
  await drawWindowIcon(badgedIcons);
}

/**
 * Gives the window its picture, which the task bar shows.
 *
 * @param icons The picture in a list.
 * @returns A promise that resolves when it is visible.
 */
async function drawWindowIcon(icons: readonly Image[]): Promise<void> {

  // There is at most one.
  await Promise.all(icons.map((icon) => getCurrentWindow().setIcon(icon)));
}

/**
 * Puts an icon into the tray, if the system has one.
 *
 * @param entries The own lines in the menu.
 * @returns A promise of true when the icon is there.
 */
async function tryTray(entries: readonly TrayEntry[]): Promise<boolean> {

  // Some Linux desktops have no tray.
  try {

    // Put it there.
    await createTray(entries);

    // The window can hide.
    return true;
  } catch (failure) {

    // Explain the problem to developers.
    console.error(failure);

    // The window has to stay in the task bar.
    return false;
  }
}

/**
 * Puts an icon into the tray, and asks before this window closes.
 *
 * @param decide Tells what to do when somebody closes the window.
 * @param entries The own lines in the menu.
 * @returns A promise that resolves when everything is ready.
 */
async function stayInNativeTray(decide: (isInTray: boolean) => CloseDecision, entries: readonly TrayEntry[]): Promise<void> {

  // Without the icon, a hidden window could never come back.
  const isInTray = await tryTray(entries);

  // From now on, somebody decides.
  await getCurrentWindow().onCloseRequested((closeEvent: CloseRequestedEvent) => {

    // Ask for the decision.
    const decision = decide(isInTray);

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

    // Without a tray, the task bar keeps the window.
    if (decision === "minimize") {

      // Make it small.
      waitForNative(getCurrentWindow().minimize());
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
 * @param screenName The buddy whose chat opens after a click, or an empty text.
 * @returns A promise that resolves when the system has the notification.
 */
async function notifyNatively(title: string, text: string, screenName: string): Promise<void> {

  // Nobody needs a notification about something on the screen.
  if (!(await isChattenInFront())) {

    // The system decides where it appears. The native part waits for the click.
    await invoke("notify_person", { title, text, screenName });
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
    stayInTray: (decide, entries) => waitForNative(stayInNativeTray(decide, entries)),
    hideWindow: () => waitForNative(getCurrentWindow().hide()),
    showUnreadCount: (unreadCount) => waitForNative(showNativeCount(unreadCount)),
    followNotifications: (handleClick) => waitForNative(listen<string>(NOTIFICATION_EVENT, (clickEvent) => handleClick(clickEvent.payload))),
    readIdleSeconds: () => invoke<number>("read_idle_seconds"),
    notifyPerson: (title, text, screenName) => waitForNative(notifyNatively(title, text, screenName)),
    canKeepPasswords: true,
    keepPassword: (screenName, password) => invoke("keep_password", { screenName, password }),
    readPassword: (screenName) => invoke<string>("read_password", { screenName }),
    forgetPassword: (screenName) => invoke("forget_password", { screenName }),
    canStartItself: true,
    readSelfStart: () => invoke<boolean>("plugin:autostart|is_enabled"),
    changeSelfStart: (isStarting) => invoke(isStarting ? "plugin:autostart|enable" : "plugin:autostart|disable"),
    wasStartedQuietly: () => invoke<boolean>("was_started_quietly"),
    reloadWindows: () => waitForNative(invoke("reload_windows")),
    canKeepAwake: true,
    keepAwake: (isAwake) => waitForNative(invoke("keep_awake", { isAwake })),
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
 * Works without a native program.
 *
 * @returns The host. A browser has no safe store for passwords, so the preview does not offer to keep them.
 */
function createPreviewProgram(): ProgramHost {

  // Most functions do nothing.
  return {
    stayInTray: ignoreInPreview,
    showUnreadCount: ignoreInPreview,
    followNotifications: ignoreInPreview,
    readIdleSeconds: () => Promise.resolve(NOTHING),
    hideWindow: ignoreInPreview,
    notifyPerson: ignoreInPreview,
    canKeepPasswords: false,
    keepPassword: () => Promise.resolve(),
    readPassword: () => Promise.resolve(NO_TEXT),
    forgetPassword: () => Promise.resolve(),
    canStartItself: false,
    readSelfStart: () => Promise.resolve(false),
    changeSelfStart: () => Promise.resolve(),
    wasStartedQuietly: () => Promise.resolve(false),
    reloadWindows: () => location.reload(),
    canKeepAwake: false,
    keepAwake: ignoreInPreview,
    quitProgram: ignoreInPreview,
  };
}

/**
 * Finds out where this page runs.
 *
 * @returns The fitting host.
 */
export function createProgramHost(): ProgramHost {

  // The preview runs in an ordinary browser.
  return isTauri() ? createNativeProgram() : createPreviewProgram();
}
