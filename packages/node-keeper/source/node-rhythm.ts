/**
 * How long the keeper of the node waits. Everything is in milliseconds.
 */

/** All durations. */
export interface NodeRhythm {

  /** The pause between two looks at the state. */
  readonly lookPause: number;

  /** The pause before each new start after an accident. The last one repeats. */
  readonly restartPauses: readonly number[];

  /** A node that ran for so long was healthy, so the pauses start again. */
  readonly healthyAfter: number;

  /** A node that takes longer to end is stopped by force. */
  readonly patience: number;
}

/** One second. */
const ONE_SECOND = 1_000;

/** Two seconds. */
const TWO_SECONDS = 2_000;

/** Ten seconds. */
const TEN_SECONDS = 10_000;

/** One minute. */
const ONE_MINUTE = 60_000;

/** Five minutes. */
const FIVE_MINUTES = 300_000;

/** The durations of the finished program. */
export const STANDARD_NODE_RHYTHM: NodeRhythm = { lookPause: TWO_SECONDS, restartPauses: [ONE_SECOND, TEN_SECONDS, ONE_MINUTE, FIVE_MINUTES], healthyAfter: FIVE_MINUTES, patience: TEN_SECONDS };
