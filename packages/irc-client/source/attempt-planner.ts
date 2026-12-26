/**
 * Decides how long to wait before the next attempt. It knows no timers, so it can be tested without waiting.
 */

// The reasons, the durations and the shared tools.
import { ABSENT, createPresent, type Optional } from "@incordex/primitives";
import type { EndReason } from "./connection-end.ts";
import type { ConnectionLimit, ConnectionRhythm } from "./connection-rhythm.ts";

/** Nothing has gone wrong yet. */
const NO_FAILURES = 0;

/** One more. */
const ONE_FAILURE = 1;

/** The end of a list. */
const LAST_POSITION = -1;

/** A connection that has never been. */
const LONG_AGO = Number.NEGATIVE_INFINITY;

/** No pause at all. */
const NO_PAUSE = 0;

/** Turns a chance from 0 to 1 into one from -1 to 1. */
const CHANCE_WIDTH = 2;

/** The middle of the chance. */
const CHANCE_MIDDLE = 1;

/** A pause that chance does not change. */
const WHOLE_PAUSE = 1;

/**
 * Takes a pause from a list whose last element repeats.
 *
 * @param pauses The pauses.
 * @param failureCount How many failures there were before.
 * @returns The pause.
 */
function pickPause(pauses: readonly number[], failureCount: number): number {

  // Later failures all get the last pause.
  return pauses.at(failureCount) ?? pauses.at(LAST_POSITION) ?? NO_PAUSE;
}

/** Plans the attempts of one visit. */
export class AttemptPlanner {

  /** The durations. */
  private readonly rhythm: ConnectionRhythm;

  /** A number from 0 to 1 that nobody can foresee. */
  private readonly drawChance: () => number;

  /** When the server has seen a connection. */
  private reachedTimes: readonly number[] = [];

  /** How many connections broke since the last good one. */
  private brokenCount = NO_FAILURES;

  /** How often the server refused the person since the last good connection. */
  private refusedCount = NO_FAILURES;

  /** Since when the server is out of reach. */
  private unreachableSince: Optional<number> = ABSENT;

  /**
   * Creates a planner.
   *
   * @param rhythm The durations.
   * @param drawChance Returns a number from 0 to 1. Tests use a fixed one.
   */
  constructor(rhythm: ConnectionRhythm, drawChance: () => number = Math.random) {

    // Keep both.
    this.rhythm = rhythm;

    // Different computers must not come at the same moment.
    this.drawChance = drawChance;
  }

  /**
   * Notes that the server has seen a connection.
   *
   * @param now The present time.
   * @returns Nothing.
   */
  noteReached(now: number): void {

    // Older ones no longer matter for any limit.
    this.reachedTimes = [...this.selectReachedTimes(now, Math.max(...this.listSpans())), now];

    // The server is there.
    this.unreachableSince = ABSENT;
  }

  /**
   * Notes that a connection has been good for a while.
   *
   * @returns Nothing.
   */
  noteSteady(): void {

    // The next problem is a new one.
    this.brokenCount = NO_FAILURES;

    // The password works.
    this.refusedCount = NO_FAILURES;
  }

  /**
   * Plans the attempt after a failure.
   *
   * @param reason What went wrong.
   * @param now The present time.
   * @returns The pause in milliseconds.
   */
  planAfter(reason: EndReason, now: number): number {

    // Everybody waits a little shorter or longer.
    const chanceFactor = WHOLE_PAUSE + this.rhythm.chanceShare * (this.drawChance() * CHANCE_WIDTH - CHANCE_MIDDLE);

    // The server may still want a longer pause.
    return this.respectLimits(this.choosePause(reason, now) * chanceFactor, now);
  }

  /**
   * Plans an attempt that should happen at once.
   *
   * @param now The present time.
   * @returns The pause in milliseconds, which is only longer than nothing when the server has seen too many connections.
   */
  planNow(now: number): number {

    // Impatience does not change the limits.
    return this.respectLimits(NO_PAUSE, now);
  }

  /**
   * Chooses the pause for a reason, and counts the failure.
   *
   * @param reason What went wrong.
   * @param now The present time.
   * @returns The pause in milliseconds.
   */
  private choosePause(reason: EndReason, now: number): number {

    // Each kind of failure has its own patience.
    switch (reason) {
      case "unreachable":
        return this.chooseUnreachablePause(now);
      case "busy":
        return Math.max(this.countBroken(), this.rhythm.busyPause);
      case "elsewhere":
        return this.rhythm.elsewherePause;
      case "refused":
      case "unfit":
        return this.countRefused();
      default:
        return this.countBroken();
    }
  }

  /**
   * Chooses the pause for a server that is out of reach.
   *
   * @param now The present time.
   * @returns The pause in milliseconds.
   */
  private chooseUnreachablePause(now: number): number {

    // The first failure starts the clock.
    const since = this.unreachableSince.isPresent ? this.unreachableSince.value : now;

    // Remember it.
    this.unreachableSince = createPresent(since);

    // After a long time, a minute more does not matter.
    return now - since < this.rhythm.longAbsence ? this.rhythm.unreachablePause : this.rhythm.longUnreachablePause;
  }

  /**
   * Counts a broken connection.
   *
   * @returns The pause that follows it.
   */
  private countBroken(): number {

    // The first one gets no pause.
    const pause = pickPause(this.rhythm.brokenPauses, this.brokenCount);

    // The next one waits longer.
    this.brokenCount += ONE_FAILURE;

    // Return the pause.
    return pause;
  }

  /**
   * Counts a refusal.
   *
   * @returns The pause that follows it.
   */
  private countRefused(): number {

    // The service for passwords can need some time.
    const pause = pickPause(this.rhythm.refusedPauses, this.refusedCount);

    // The next one waits longer.
    this.refusedCount += ONE_FAILURE;

    // Return the pause.
    return pause;
  }

  /**
   * Makes a pause longer when the server has seen too many connections.
   *
   * @param pause The wanted pause.
   * @param now The present time.
   * @returns The allowed pause.
   */
  private respectLimits(pause: number, now: number): number {

    // The strictest limit counts.
    return Math.max(pause, ...this.rhythm.limits.map((limit) => this.waitForLimit(limit, now)));
  }

  /**
   * Computes when a limit allows the next connection.
   *
   * @param limit The limit.
   * @param now The present time.
   * @returns The pause in milliseconds.
   */
  private waitForLimit(limit: ConnectionLimit, now: number): number {

    // Of the connections in this time, the one that has to be over first.
    const oldestTime = this.selectReachedTimes(now, limit.spanInMilliseconds).at(-limit.connectionCount) ?? LONG_AGO;

    // Without enough connections, this lies in the past.
    return oldestTime + limit.spanInMilliseconds - now;
  }

  /**
   * Selects the connections of the last time.
   *
   * @param now The present time.
   * @param spanInMilliseconds How far to look back.
   * @returns The times.
   */
  private selectReachedTimes(now: number, spanInMilliseconds: number): readonly number[] {

    // Compare each time.
    return this.reachedTimes.filter((reachedTime) => now - reachedTime < spanInMilliseconds);
  }

  /**
   * Lists the times of all limits.
   *
   * @returns The times in milliseconds.
   */
  private listSpans(): readonly number[] {

    // Take one number from each limit.
    return this.rhythm.limits.map((limit) => limit.spanInMilliseconds);
  }
}
