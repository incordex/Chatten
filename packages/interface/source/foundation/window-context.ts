/**
 * What every window gets when it opens.
 */

// The desk and the other windows.
import type { BuddyView, DeskEvent, DeskSnapshot } from "@chatten/desk-protocol";
import { findFirst, type Optional } from "@incordex/primitives";
import type { DeskBridge } from "./desk-bridge.ts";
import type { ProgramHost } from "./program-host.ts";
import type { WindowHost } from "./window-host.ts";

/** What a window needs. */
export interface WindowContext extends DeskBridge, WindowHost, ProgramHost {

  /** The buddy to whom the window belongs, or an empty text. */
  readonly screenName: string;
}

/** A window that is open. */
export interface OpenWindow {

  /** Receives everything that happens. */
  readonly handleEvent: (event: DeskEvent) => void;
}

/**
 * Finds a buddy in the state.
 *
 * @param snapshot The state.
 * @param screenName The screen name in any spelling.
 * @returns The buddy, or an absent value.
 */
export function findBuddy(snapshot: DeskSnapshot, screenName: string): Optional<BuddyView> {

  // Capital letters make no difference.
  return findFirst(snapshot.buddies, (buddy) => buddy.screenName.toLowerCase() === screenName.toLowerCase());
}
