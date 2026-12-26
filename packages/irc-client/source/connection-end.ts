/**
 * Why a connection to an IRC server has ended. The reason decides whether and when Chatten tries again.
 */

/**
 * The reasons.
 *
 * - `wanted`: the person signs off.
 * - `unreachable`: nobody answered at the address.
 * - `broken`: the server was there, and then it was not.
 * - `busy`: the server does not want so many connections.
 * - `refused`: the server does not accept the password, or cannot check it at the moment.
 * - `name`: somebody else has the screen name, or the server does not allow it.
 * - `elsewhere`: another computer of the same person has the screen name, and is really there.
 * - `unfit`: the server lacks an ability that Chatten needs, or lacks it at the moment.
 */
export type EndReason = "wanted" | "unreachable" | "broken" | "busy" | "refused" | "name" | "elsewhere" | "unfit";

/** Servers have no common words for this, but nearly all of them use one of these. */
const BUSY_PATTERN = /throttl|too fast|too many|try again later/iu;

/** Reasons that would be the same a moment later, if the person has never been signed on. */
const FINAL_REASONS: ReadonlySet<EndReason> = new Set<EndReason>(["wanted", "refused", "name", "unfit"]);

/**
 * Reads the last words of a server.
 *
 * @param farewellText What the server says before it hangs up.
 * @returns The reason.
 */
export function readFarewell(farewellText: string): EndReason {

  // Everything unknown counts as an accident.
  return BUSY_PATTERN.test(farewellText) ? "busy" : "broken";
}

/**
 * Decides whether another attempt makes sense for somebody who was never signed on.
 *
 * @param reason Why the attempt failed.
 * @returns True when only the person can help.
 */
export function isFinalReason(reason: EndReason): boolean {

  // The network can come back alone. A wrong password stays wrong.
  return FINAL_REASONS.has(reason);
}
