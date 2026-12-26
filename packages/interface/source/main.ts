/**
 * The start of every window. The address of the page tells which window it is.
 */

// The style sheet, the desk and all windows.
import "./styles/chatten.css";
import type { DeskEvent } from "@chatten/desk-protocol";
import { showMessageBox } from "./components/boxes.ts";
import { prepareContextMenus } from "./components/context-menu.ts";
import { preparePopovers } from "./components/popover.ts";
import { rememberPictures } from "./components/portrait.ts";
import { connectToDesk } from "./foundation/desk-bridge.ts";
import { translate } from "./foundation/language.ts";
import { createProgramHost } from "./foundation/program-host.ts";
import { followTheme } from "./foundation/theme.ts";
import { createWindowLabel, readWindowRequest, type WindowView } from "./foundation/window-catalog.ts";
import type { OpenWindow, WindowContext } from "./foundation/window-context.ts";
import { createWindowHost } from "./foundation/window-host.ts";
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
  away: openAwayWindow,
  "buddy-info": openBuddyInfoWindow,
  setup: openSetupWindow,
  "recovery-words": openRecoveryWordsWindow,
  "add-buddy": openAddBuddyWindow,
  postage: openPostageWindow,
  profile: openProfileWindow,
  picture: openPictureWindow,
  saving: openSavingWindow,
};

/**
 * Opens the window that belongs to this page.
 *
 * @returns A promise that resolves when the window is ready.
 */
async function openThisWindow(): Promise<void> {

  // Choose the colors before anything is drawn.
  followTheme();

  // Know how to work with windows.
  const windowHost = createWindowHost();

  // The first window waits for the right colors.
  windowHost.revealWindow();

  // Only useful menus appear under the right mouse button.
  prepareContextMenus();

  // Small boxes close in the same way.
  preparePopovers();

  // Read which window this is.
  const request = readWindowRequest();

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
  openWindows.push(WINDOW_OPENERS[request.view]({ ...bridge, ...windowHost, ...programHost, screenName: request.screenName }));

  // Ask for the state.
  bridge.sendCommand({ kind: "refresh" });
}

// A window that does not open must say why.
openThisWindow().catch((failure: unknown) => document.body.append(String(failure)));
