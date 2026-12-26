/**
 * Keeps the password in the safe store of the system, when the person wants to stay signed on.
 */

// The setting and the program.
import { stayingOn } from "./preferences.ts";
import type { ProgramHost } from "./program-host.ts";

/** The store has nothing. */
export const NO_PASSWORD = "";

/** What the store needs. */
type PasswordStore = Pick<ProgramHost, "canKeepPasswords" | "keepPassword" | "readPassword" | "forgetPassword">;

/**
 * Reads the kept password.
 *
 * @param store The safe store.
 * @param screenName The name of the person.
 * @returns A promise of the password. It is empty when nothing is kept, or when the store is locked.
 */
export async function readKeptPassword(store: PasswordStore, screenName: string): Promise<string> {

  // Most people type their password.
  if (!store.canKeepPasswords || stayingOn.read() !== "on") {

    // There is nothing to read.
    return NO_PASSWORD;
  }

  // A locked store is no reason to stop.
  try {

    // The system can ask the person first.
    return await store.readPassword(screenName);
  } catch (failure) {

    // Explain the problem to developers.
    console.error(failure);

    // The person types the password.
    return NO_PASSWORD;
  }
}

/**
 * Keeps the password from now on.
 *
 * @param store The safe store.
 * @param screenName The name of the person.
 * @param password The password.
 * @returns A promise of true when the store has taken it.
 */
export async function startStaying(store: PasswordStore, screenName: string, password: string): Promise<boolean> {

  // Some systems have no store, or a locked one.
  try {

    // Keep it.
    await store.keepPassword(screenName, password);

    // The next start uses it.
    stayingOn.change("on");

    // Tell that it worked.
    return true;
  } catch (failure) {

    // Explain the problem to developers.
    console.error(failure);

    // The person has to know.
    return false;
  }
}

/**
 * Removes the password from the store.
 *
 * @param store The safe store.
 * @param screenName The name of the person.
 * @returns Nothing.
 */
export function endStaying(store: PasswordStore, screenName: string): void {

  // The next start asks for the password.
  stayingOn.change("off");

  // Remove it. A store without the password is fine too.
  store.forgetPassword(screenName).catch((failure: unknown) => console.error(failure));
}
