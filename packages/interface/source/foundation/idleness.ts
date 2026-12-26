/**
 * Notices when nobody was at the computer for a while, and when somebody comes back.
 */

// The person decides how long a while is.
import { automaticAway } from "./preferences.ts";

/** How often the program looks. */
const LOOKING_PAUSE_IN_MILLISECONDS = 15_000;

/** Seconds of one minute. */
const SECONDS_PER_MINUTE = 60;

/** Somebody who has just touched the mouse is back. */
const RETURN_LIMIT_IN_SECONDS = 20;

/**
 * Watches whether somebody is at the computer.
 *
 * @param readIdleSeconds Reads for how long nobody has touched anything.
 * @param handleLeaving What happens when nobody was there for a while.
 * @param handleReturn What happens when somebody is there again.
 * @returns Nothing.
 */
export function watchIdleness(readIdleSeconds: () => Promise<number>, handleLeaving: () => void, handleReturn: () => void): void {

  // Everything starts with somebody at the computer.
  let isGone = false;

  /**
   * Looks once.
   *
   * @returns A promise that resolves after the look.
   */
  async function look(): Promise<void> {

    // Read the choice again, because it can change at any time.
    const choice = automaticAway.read();

    // Ask the system.
    const idleSeconds = await readIdleSeconds();

    // Nobody was here for a while.
    if (!isGone && choice !== "off" && idleSeconds >= Number(choice) * SECONDS_PER_MINUTE) {

      // Say it once.
      isGone = true;

      // Tell the window.
      handleLeaving();
    }

    // Somebody is back.
    if (isGone && idleSeconds < RETURN_LIMIT_IN_SECONDS) {

      // Say it once.
      isGone = false;

      // Tell the window.
      handleReturn();
    }
  }

  // A system that cannot answer changes nothing.
  setInterval(() => look().catch((failure: unknown) => console.error(failure)), LOOKING_PAUSE_IN_MILLISECONDS);
}
