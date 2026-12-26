/**
 * All durations of staying connected in one place, so that tests can use shorter ones.
 */

/** The extra time that a slow server gets for each line. */
const TWO_SECONDS = 2_000;

/** The rhythm of looking at the clock and the network. */
const FIVE_SECONDS = 5_000;

/** No pause. */
const AT_ONCE = 0;

/** The second pause of a broken connection, and the first sign of a dead one. */
const TEN_SECONDS = 10_000;

/** The pause while the server is out of reach, and the shortest sleep that matters. */
const FIFTEEN_SECONDS = 15_000;

/** The third pause of a broken connection, and the patience with a silent one. */
const TWENTY_SECONDS = 20_000;

/** The rhythm of asking for a sign of life. Every known router remembers a connection longer than this. */
const THIRTY_SECONDS = 30_000;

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

  /** The pause while another computer of the same person has the name. */
  readonly elsewherePause: number;

  /** How long each step for taking the name back may take. */
  readonly recoveryPause: number;

  /** How often the server is asked for a sign of life. */
  readonly heartbeatPause: number;

  /** After this time without an answer, the connection is unsteady. */
  readonly unsteadyAfter: number;

  /** After this time without an answer, a second connection is opened. */
  readonly silentAfter: number;

  /** The same time after the computer has slept, or has got another network. */
  readonly quickSilentAfter: number;

  /** After this time without an answer, the connection is given up. */
  readonly lostAfter: number;

  /** The extra time for each line that the server may still have to read. */
  readonly patiencePerLine: number;

  /** How often to look at the clock and the network. */
  readonly lookPause: number;

  /** A jump of the clock that is longer than this means that the computer has slept. */
  readonly sleepAfter: number;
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
  elsewherePause: FIVE_MINUTES,
  recoveryPause: FIVE_SECONDS,
  heartbeatPause: THIRTY_SECONDS,
  unsteadyAfter: TEN_SECONDS,
  silentAfter: TWENTY_SECONDS,
  quickSilentAfter: FIVE_SECONDS,
  lostAfter: ONE_MINUTE,
  patiencePerLine: TWO_SECONDS,
  lookPause: FIVE_SECONDS,
  sleepAfter: FIFTEEN_SECONDS,
};
