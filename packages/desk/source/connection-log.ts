/**
 * Remembers how the connection to the IRC server went during one visit. It lives in memory and goes away with the visit.
 */

// The words of the windows and the shared tools.
import type { ConnectionGapView, ConnectionState, ConnectionView } from "@chatten/desk-protocol";
import type { Problem } from "@chatten/foundation";
import type { EndReason } from "@chatten/irc-client";

/** The windows show so many gaps. */
const MAXIMUM_GAP_COUNT = 20;

/** The newest gap. */
const LAST_POSITION = -1;

/** One more. */
const ONE_GAP = 1;

/** Something that has not happened yet. */
export const NEVER = 0;

/** The connection of nobody. */
export const NO_CONNECTION: ConnectionView = { state: "none", isPersistent: false, nextAttemptAt: NEVER, connectedAt: NEVER, gapCount: NEVER, gapMilliseconds: NEVER, gaps: [] };

/**
 * Selects the gap that is not over yet.
 *
 * @param gaps All gaps in order.
 * @returns A list with this gap, or an empty list.
 */
function selectOpenGap(gaps: readonly ConnectionGapView[]): readonly ConnectionGapView[] {

  // Only the last one can be open.
  return gaps.slice(LAST_POSITION).filter((gap) => gap.endedAt === NEVER);
}

/**
 * Ends gaps.
 *
 * @param gaps The gaps.
 * @param now The present time.
 * @returns The finished gaps.
 */
function endGaps(gaps: readonly ConnectionGapView[], now: number): readonly ConnectionGapView[] {

  // The start and the problem stay.
  return gaps.map((gap) => ({ ...gap, endedAt: now }));
}

/**
 * Adds the durations of gaps.
 *
 * @param gaps The finished gaps.
 * @returns The time in milliseconds.
 */
function sumDurations(gaps: readonly ConnectionGapView[]): number {

  // Start with nothing.
  return gaps.reduce((total, gap) => total + gap.endedAt - gap.startedAt, NEVER);
}

/** Keeps the log of one visit. */
export class ConnectionLog {

  /** What the windows see. */
  private view: ConnectionView = { ...NO_CONNECTION, state: "connecting" };

  /**
   * Reads the log.
   *
   * @returns What the windows see.
   */
  readView(): ConnectionView {

    // The view is never changed in place, so it is safe to share.
    return this.view;
  }

  /**
   * Notes that the person is on the server.
   *
   * @param now The present time in milliseconds since 1970.
   * @returns Nothing.
   */
  noteConnected(now: number): void {

    // A second connection can take over without a gap.
    if (this.view.state !== "steady" && this.view.state !== "unsteady") {

      // The connection counts from now on.
      this.view = { ...this.view, connectedAt: now };

      // The gap is over.
      this.closeGap(now);
    }

    // Everything is good.
    this.changeState("steady");
  }

  /**
   * Notes whether the server answers in time.
   *
   * @param isSteady Whether it does.
   * @returns Nothing.
   */
  noteSteadiness(isSteady: boolean): void {

    // This is no gap yet.
    this.changeState(isSteady ? "steady" : "unsteady");
  }

  /**
   * Notes that the connection has ended, or that an attempt has failed.
   *
   * @param problem What went wrong.
   * @param reason The kind of the problem.
   * @param now The present time.
   * @returns Nothing.
   */
  noteGap(problem: Problem, reason: EndReason, now: number): void {

    // Before the first sign-on, there is nothing to interrupt. Failed attempts belong to the same gap.
    if (this.view.state === "steady" || this.view.state === "unsteady") {

      // A new gap starts.
      this.view = { ...this.view, gapCount: this.view.gapCount + ONE_GAP, gaps: [...this.view.gaps, { startedAt: now, endedAt: NEVER, problem }].slice(-MAXIMUM_GAP_COUNT) };
    }

    // Tell how it goes on.
    this.changeState(reason === "elsewhere" ? "elsewhere" : "waiting");
  }

  /**
   * Notes when Chatten tries again.
   *
   * @param nextAttemptAt The time in milliseconds since 1970.
   * @returns Nothing.
   */
  notePlan(nextAttemptAt: number): void {

    // The reason for the waiting stays.
    this.changeState(this.view.state, nextAttemptAt);
  }

  /**
   * Notes whether the server shows the person as online even without a connection.
   *
   * @param isPersistent Whether it does.
   * @returns Nothing.
   */
  notePersistence(isPersistent: boolean): void {

    // The rest stays the same.
    this.view = { ...this.view, isPersistent };
  }

  /**
   * Notes that an attempt has started.
   *
   * @returns Nothing.
   */
  noteAttempt(): void {

    // Nobody has to wait any more.
    this.changeState("connecting");
  }

  /**
   * Changes the state.
   *
   * @param state The new state.
   * @param nextAttemptAt When Chatten tries again.
   * @returns Nothing.
   */
  private changeState(state: ConnectionState, nextAttemptAt: number = NEVER): void {

    // Both belong together.
    this.view = { ...this.view, state, nextAttemptAt };
  }

  /**
   * Notes the end of the last gap.
   *
   * @param now The present time.
   * @returns Nothing.
   */
  private closeGap(now: number): void {

    // The first sign-on follows no gap.
    const openGaps = selectOpenGap(this.view.gaps);

    // Its end is known now.
    const closedGaps = endGaps(openGaps, now);

    // Count the time, and put the finished gap into its place.
    this.view = { ...this.view, gaps: [...this.view.gaps.slice(NEVER, this.view.gaps.length - openGaps.length), ...closedGaps], gapMilliseconds: this.view.gapMilliseconds + sumDurations(closedGaps) };
  }
}
