/**
 * All durations of staying connected in one place, so that tests can use shorter ones.
 */

/** No pause. */
const AT_ONCE = 0;

/** The second pause of a broken connection. */
const TEN_SECONDS = 10_000;

/** The pause while the server is out of reach. */
const FIFTEEN_SECONDS = 15_000;

/** The third pause of a broken connection. */
const TWENTY_SECONDS = 20_000;

/** The time in which servers count connections. */
const ONE_MINUTE = 60_000;

/** The last pause of a broken connection. */
const TWO_MINUTES = 120_000;

/** The last pause after a refusal. */
const FIVE_MINUTES = 300_000;

/** The longer time in which servers count connections. */
const TEN_MINUTES = 600_000;

/** After this time, the server is away for long. */
const ONE_HOUR = 3_600_000;

/** The most connections that a server sees in a certain time. */
export interface ConnectionLimit {

  /** The number of connections. */
  readonly connectionCount: number;

  /** The time. */
  readonly spanInMilliseconds: number;
}

/** When Chatten tries again. */
export interface ConnectionRhythm {

  /** The pauses after a connection that broke. The last one repeats. */
  readonly brokenPauses: readonly number[];

  /** The pause after an attempt that has not reached the server. */
  readonly unreachablePause: number;

  /** The same pause when the server has been away for long. */
  readonly longUnreachablePause: number;

  /** What counts as long. */
  readonly longAbsence: number;

  /** The shortest pause after a server that complains about too many connections. */
  readonly busyPause: number;

  /** The pauses after a refusal, for somebody whose password has worked. The last one repeats. */
  readonly refusedPauses: readonly number[];

  /** After this time, a connection counts as good, and the pauses start from the beginning. */
  readonly steadyAfter: number;

  /** By which share a pause can be longer or shorter by chance. */
  readonly chanceShare: number;

  /** What the server may see at most. */
  readonly limits: readonly ConnectionLimit[];
}

/** The rhythm of the program. The limits stay below the standard settings of the common servers. */
export const STANDARD_RHYTHM: ConnectionRhythm = {
  brokenPauses: [AT_ONCE, TEN_SECONDS, TWENTY_SECONDS, ONE_MINUTE, TWO_MINUTES],
  unreachablePause: FIFTEEN_SECONDS,
  longUnreachablePause: ONE_MINUTE,
  longAbsence: ONE_HOUR,
  busyPause: TWO_MINUTES,
  refusedPauses: [ONE_MINUTE, TWO_MINUTES, FIVE_MINUTES],
  steadyAfter: ONE_MINUTE,
  chanceShare: 0.25,
  limits: [
    { connectionCount: 3, spanInMilliseconds: ONE_MINUTE },
    { connectionCount: 15, spanInMilliseconds: TEN_MINUTES },
  ],
};
