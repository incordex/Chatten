/**
 * The way from a window to the desk and back.
 */

// The commands and the events.
import type { DeskCommand, DeskEvent } from "@chatten/desk-protocol";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

/** The name of the native function that passes a command on. */
const SEND_COMMAND = "send_to_desk";

/** The name of the native event that carries an event of the desk. */
const DESK_EVENT = "desk-event";

/** Where the preview server waits. */
const PREVIEW_PATH = "/desk";

/** Receives the events of the desk. */
export type DeskEventHandler = (event: DeskEvent) => void;

/** The way to the desk. */
export interface DeskBridge {

  /** Sends a command. */
  readonly sendCommand: (command: DeskCommand) => void;
}

/**
 * Reads an event.
 *
 * @param eventText The event as text.
 * @returns The event.
 */
function readEvent(eventText: string): DeskEvent {

  // Only the own desk can send events, so the cast is safe.
  return JSON.parse(eventText) as DeskEvent;
}

/**
 * Connects through the native program.
 *
 * @param handleEvent Receives the events.
 * @returns The way to the desk, once it is open.
 */
async function connectNatively(handleEvent: DeskEventHandler): Promise<DeskBridge> {

  // Listen before the first command, so that no answer is lost.
  await listen<string>(DESK_EVENT, ({ payload }) => handleEvent(readEvent(payload)));

  // Pass commands on as text.
  return {
    sendCommand: (command) => {

      // A lost desk closes the whole program, so a failure needs no answer here.
      invoke(SEND_COMMAND, { commandText: JSON.stringify(command) }).catch((failure: unknown) => console.error(failure));
    },
  };
}

/**
 * Connects through the preview server.
 *
 * @param handleEvent Receives the events.
 * @returns The way to the desk, once it is open.
 */
function connectToPreview(handleEvent: DeskEventHandler): Promise<DeskBridge> {

  // The server that delivered this page also has the desk.
  const socket = new WebSocket(`ws://${location.host}${PREVIEW_PATH}`);

  // Pass events on.
  socket.addEventListener("message", (messageEvent: MessageEvent<string>) => handleEvent(readEvent(messageEvent.data)));

  // Wait until commands can be sent.
  return new Promise((resolve) => {

    // The connection is open now.
    socket.addEventListener("open", () => resolve({ sendCommand: (command) => socket.send(JSON.stringify(command)) }));
  });
}

/**
 * Connects a window with the desk.
 *
 * @param handleEvent Receives the events.
 * @returns The way to the desk, once it is open.
 */
export function connectToDesk(handleEvent: DeskEventHandler): Promise<DeskBridge> {

  // The preview runs in an ordinary browser.
  return isTauri() ? connectNatively(handleEvent) : connectToPreview(handleEvent);
}
