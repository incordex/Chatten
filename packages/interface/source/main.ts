/**
 * The start of every window. The address of the page tells which window it is.
 */

// The style sheet, the desk and all windows.
import "./styles/chatten.css";
import type { DeskEvent } from "@chatten/desk-protocol";
import { showMessageBox } from "./components/boxes.ts";
import { prepareContextMenus } from "./components/context-menu.ts";
import { prepareDrops } from "./components/file-offer.ts";
import { preparePopovers } from "./components/popover.ts";
import { rememberPictures } from "./components/portrait.ts";
import { connectToDesk, type DeskBridge } from "./foundation/desk-bridge.ts";
import { readLanguageCode, translate } from "./foundation/language.ts";
import { readScale, showColors } from "./foundation/look.ts";
import { addOpenChat } from "./foundation/open-chats.ts";
import { chatWindows, followPreferences } from "./foundation/preferences.ts";
import { createProgramHost } from "./foundation/program-host.ts";
import { followTheme } from "./foundation/theme.ts";
import { createWindowLabel, readWindowRequest, type WindowRequest, type WindowView } from "./foundation/window-catalog.ts";
import type { OpenWindow, WindowContext } from "./foundation/window-context.ts";
import { createWindowHost, type WindowHost } from "./foundation/window-host.ts";
import { openChatsWindow } from "./windows/chats-window.ts";
import { openConversationWindow } from "./windows/conversation-window.ts";
import {
  openAddBuddyWindow,
  openAwayWindow,
  openBuddyInfoWindow,
  openPostageWindow,
  openProfileWindow,
} from "./windows/dialog-windows.ts";
import { openMainWindow } from "./windows/main-window.ts";
import { openPictureWindow } from "./windows/picture-window.ts";
import { openRecoveryWordsWindow } from "./windows/recovery-words-window.ts";
import { openRoomWindow } from "./windows/room-window.ts";
import { openSavingWindow } from "./windows/saving-window.ts";
import { openSetupWindow } from "./windows/setup-window.ts";

/** The name in notifications. */
const PROGRAM_NAME = "Chatten";

/** The window of news for which nobody asked. */
const NO_WINDOW = "";

/** How each window opens. */
const WINDOW_OPENERS: Readonly<Record<WindowView, (context: WindowContext) => OpenWindow>> = {
  main: openMainWindow,
  conversation: openConversationWindow,
  chats: openChatsWindow,
  away: openAwayWindow,
  "buddy-info": openBuddyInfoWindow,
  setup: openSetupWindow,
  "recovery-words": openRecoveryWordsWindow,
  "add-buddy": openAddBuddyWindow,
  postage: openPostageWindow,
  profile: openProfileWindow,
  picture: openPictureWindow,
  saving: openSavingWindow,
  room: openRoomWindow,
};

/**
 * Opens a chat behind a tab, when the person wants all chats in one window.
 *
 * @param bridge The way to the desk.
 * @param windowHost Works with windows.
 * @returns The same functions, which know about tabs.
 */
function createTabHost(bridge: DeskBridge, windowHost: WindowHost): Pick<WindowHost, "openWindow" | "openQuietly"> {

  /**
   * Opens a window or a tab.
   *
   * @param request The window.
   * @param isWanted Whether the person asked for it.
   * @returns Nothing.
   */
  function openPlace(request: WindowRequest, isWanted: boolean): void {

    // Some chats have a tab instead of a window.
    const isTab = request.view === "conversation" && chatWindows.read() === "tabs";

    // All tabs are in the same window.
    const place: WindowRequest = isTab ? { view: "chats", screenName: NO_WINDOW } : request;

    // The window of the tabs has to know who is meant.
    if (isTab) {

      // A window that is just opening reads the list.
      addOpenChat(request.screenName);

      // An open window hears the event.
      bridge.sendCommand({ kind: "show-chat", screenName: request.screenName, isWanted });
    }

    // Both ways end at a window.
    if (isWanted) {

      // Bring it to the front.
      windowHost.openWindow(place);
    } else {

      // Leave the keyboard where it is.
      windowHost.openQuietly(place);
    }
  }

  // Hand out both functions.
  return { openWindow: (request) => openPlace(request, true), openQuietly: (request) => openPlace(request, false) };
}

/**
 * Shows the colors and the size that the person has chosen.
 *
 * @param windowHost The window.
 * @returns Nothing.
 */
function showLook(windowHost: WindowHost): void {

  // The style sheet knows all colors.
  showColors();

  // The window grows with its words.
  windowHost.scaleWindow(readScale());
}

/**
 * Opens the window that belongs to this page.
 *
 * @returns A promise that resolves when the window is ready.
 */
async function openThisWindow(): Promise<void> {

  // Screen readers speak each language differently.
  document.documentElement.lang = readLanguageCode();

  // Choose the colors before anything is drawn.
  followTheme();

  // Know how to work with windows.
  const windowHost = createWindowHost();

  // Read which window this is.
  const request = readWindowRequest();

  // The colors and the size can change at any time.
  followPreferences(() => showLook(windowHost));

  // The first window decides for itself, because it can start in the tray.
  if (request.view !== "main") {

    // Remember where the window goes.
    windowHost.revealWindow(true);
  }

  // Only useful menus appear under the right mouse button.
  prepareContextMenus();

  // A dropped file must not take the place of the window.
  prepareDrops();

  // Small boxes close in the same way.
  preparePopovers();

  // Its name tells the desk where problems belong.
  const windowLabel = createWindowLabel(request);

  // Know how to work with the whole program.
  const programHost = createProgramHost();

  // Collect the receivers of events. The window comes after the connection.
  const openWindows: OpenWindow[] = [];

  /**
   * Passes an event on.
   *
   * @param event The event.
   * @returns Nothing.
   */
  function passToWindow(event: DeskEvent): void {

    // There is one receiver as soon as the window is open.
    openWindows.forEach((openWindow) => openWindow.handleEvent(event));
  }

  /**
   * Keeps pictures, and passes every event on.
   *
   * @param event The event.
   * @returns Nothing.
   */
  function passEvent(event: DeskEvent): void {

    // The next state names these pictures.
    if (event.kind === "pictures") {

      // Keep them for all drawings.
      rememberPictures(event.pictures);
    }

    // Problems appear where they happened.
    if (event.kind === "notice" && event.windowLabel === windowLabel) {

      // Say it in this window.
      showMessageBox(translate(event.text, event.values));
    }

    // Nobody asked for news from the background.
    if (event.kind === "notice" && event.windowLabel === NO_WINDOW && request.view === "main") {

      // Say it in the first window.
      showMessageBox(translate(event.text, event.values));

      // That window can be hidden in the tray.
      programHost.notifyPerson(PROGRAM_NAME, translate(event.text, event.values), request.screenName);
    }

    // The window decides what the event means.
    passToWindow(event);
  }

  // Connect first, because a window can ask for something right away.
  const bridge = await connectToDesk(passEvent, windowLabel);

  // Open the window.
  openWindows.push(WINDOW_OPENERS[request.view]({ ...bridge, ...windowHost, ...createTabHost(bridge, windowHost), ...programHost, screenName: request.screenName }));

  // Ask for the state.
  bridge.sendCommand({ kind: "refresh" });
}

// A window that does not open must say why.
openThisWindow().catch((failure: unknown) => document.body.append(String(failure)));
