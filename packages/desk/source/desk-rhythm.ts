/**
 * How long the desk waits before it tells something. Everything is in milliseconds.
 */

// The durations of the connection belong to it.
import { type ConnectionRhythm, STANDARD_RHYTHM } from "@chatten/irc-client";

/** All durations of a desk. */
export interface DeskRhythm extends ConnectionRhythm {

  /** How long somebody who has vanished is still shown as online. */
  readonly doorPause: number;

  /** After this time without a connection, the person hears about it once. */
  readonly longGap: number;
}

/** Most people who vanish are back within half a minute. */
const HALF_A_MINUTE = 30_000;

/** Shorter gaps are not worth a notification. */
const FIVE_MINUTES = 300_000;

/** The durations of the finished program. */
export const STANDARD_DESK_RHYTHM: DeskRhythm = { ...STANDARD_RHYTHM, doorPause: HALF_A_MINUTE, longGap: FIVE_MINUTES };
