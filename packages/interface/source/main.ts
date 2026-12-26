/**
 * The start of every window. The address of the page tells which window it is.
 */

// The style sheet, the desk and all windows.
import "./styles/chatten.css";
import type { DeskEvent } from "@chatten/desk-protocol";
import { connectToDesk } from "./foundation/desk-bridge.ts";
import { followTheme } from "./foundation/theme.ts";
import { readWindowRequest, type WindowView } from "./foundation/window-catalog.ts";
import type { OpenWindow, WindowContext } from "./foundation/window-context.ts";
import { createWindowHost } from "./foundation/window-host.ts";
import { openConversationWindow } from "./windows/conversation-window.ts";
import {
  openAddBuddyWindow,
  openAwayWindow,
  openBuddyInfoWindow,
  openPostageWindow,
  openProfileWindow,
  openRecoveryWordsWindow,
  openSetupWindow,
} from "./windows/dialog-windows.ts";
import { openMainWindow } from "./windows/main-window.ts";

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

  // Read which window this is.
  const { view, screenName } = readWindowRequest();

  // Collect the receivers of events. The window comes after the connection.
  const openWindows: OpenWindow[] = [];

  /**
   * Passes an event on.
   *
   * @param event The event.
   * @returns Nothing.
   */
  function passEvent(event: DeskEvent): void {

    // There is one receiver as soon as the window is open.
    openWindows.forEach((openWindow) => openWindow.handleEvent(event));
  }

  // Connect first, because a window can ask for something right away.
  const bridge = await connectToDesk(passEvent);

  // Open the window.
  openWindows.push(WINDOW_OPENERS[view]({ ...bridge, ...windowHost, screenName }));

  // Ask for the state.
  bridge.sendCommand({ kind: "refresh" });
}

// A window that does not open must say why.
openThisWindow().catch((failure: unknown) => document.body.append(String(failure)));
