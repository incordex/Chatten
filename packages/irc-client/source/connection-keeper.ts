/**
 * Keeps somebody on the IRC server for a whole visit, from signing on to signing off.
 *
 * One session is one connection, and connections end for many reasons. The keeper opens the next one.
 * Before the first sign-on, a wrong password ends the visit. Afterwards only the person can end it.
 */

// The session, the plan and the shared tools.
import type { Problem } from "@chatten/foundation";
import { ABSENT, createPresent, type Optional } from "@incordex/primitives";
import { AttemptPlanner } from "./attempt-planner.ts";
import { type EndReason, isFinalReason } from "./connection-end.ts";
import { type ConnectionRhythm, STANDARD_RHYTHM } from "./connection-rhythm.ts";
import { IrcSession, type IrcSessionHandler, type SignOnRequest } from "./irc-session.ts";
import type { LineUrgency, WaitingUrgency } from "./line-queue.ts";

/** Receives what happens during a visit. */
export interface ConnectionKeeperHandler extends Pick<IrcSessionHandler, "handleNotice" | "handlePresence"> {

  /** The person is on the server. This happens again after each gap, and only the first time is the first one. */
  readonly handleSignedOn: (isFirstTime: boolean) => void;

  /** The connection is gone, or an attempt failed. The keeper tries again by itself. */
  readonly handleGap: (problem: Problem) => void;

  /** The server does not let the person in, and only the person can change that. The visit is over. */
  readonly handleGivenUp: (problem: Problem) => void;
}

/** One visit to an IRC server. */
export class ConnectionKeeper {

  /** Who wants to be where. Later changes of the settings do not reach it. */
  private request: SignOnRequest;

  /** Receives what happens. */
  private readonly handler: ConnectionKeeperHandler;

  /** The durations. */
  private readonly rhythm: ConnectionRhythm;

  /** Knows how long to wait. */
  private readonly planner: AttemptPlanner;

  /** The timer of the next attempt, or the one that waits for a steady connection. */
  private readonly timers = new Set<NodeJS.Timeout>();

  /** The present connection, or the present attempt. */
  private session: Optional<IrcSession> = ABSENT;

  /** Whether the server knows the person at the moment. */
  private isOnServer = false;

  /** Whether the password has worked during this visit. */
  private hasBeenOnServer = false;

  /** Whether the visit is over. */
  private isOver = false;

  /**
   * Starts a visit.
   *
   * @param request Who wants to be where.
   * @param handler Receives what happens.
   * @param rhythm The durations.
   */
  constructor(request: SignOnRequest, handler: ConnectionKeeperHandler, rhythm: ConnectionRhythm = STANDARD_RHYTHM) {

    // Keep the request.
    this.request = request;

    // Keep the handler.
    this.handler = handler;

    // Keep the durations.
    this.rhythm = rhythm;

    // Plan with them.
    this.planner = new AttemptPlanner(rhythm);

    // Go there.
    this.connect();
  }

  /**
   * Tells whether the server knows the person at the moment.
   *
   * @returns True outside of gaps.
   */
  get isSignedOn(): boolean {

    // The session tells every change.
    return this.isOnServer;
  }

  /**
   * Tells whether the password has worked during this visit.
   *
   * @returns True after the first sign-on.
   */
  get wasSignedOn(): boolean {

    // This never changes back.
    return this.hasBeenOnServer;
  }

  /**
   * Ends the visit.
   *
   * @returns Nothing.
   */
  signOff(): void {

    // Nothing starts again after this.
    this.isOver = true;

    // Forget the next attempt.
    this.clearTimers();

    // Say goodbye, also in the middle of an attempt.
    this.withSession((session) => session.signOff());
  }

  /**
   * Tries again without waiting for the next planned attempt.
   *
   * @returns Nothing.
   */
  connectNow(): void {

    // A connection or an attempt is better than a new one.
    if (!this.session.isPresent && !this.isOver) {

      // The server may still need a pause.
      this.scheduleAttempt(this.planner.planNow(Date.now()));
    }
  }

  /**
   * Sends a notice. Without a connection it is lost.
   *
   * @param receiverName The screen name of the receiver.
   * @param text The text, which must fit into one line.
   * @param urgency How urgent it is.
   * @returns Nothing.
   */
  sendNotice(receiverName: string, text: string, urgency: LineUrgency): void {

    // The courier repeats what matters after the gap.
    this.withSession((session) => session.sendNotice(receiverName, text, urgency));
  }

  /**
   * Forgets lines that have not left yet.
   *
   * @param urgency Which kind of lines.
   * @returns Nothing.
   */
  dropLines(urgency: WaitingUrgency): void {

    // A gap forgets them anyway.
    this.withSession((session) => session.dropLines(urgency));
  }

  /**
   * Tells people with other IRC programs whether somebody is at the computer.
   *
   * @param awayText The away message, or an empty text after coming back.
   * @returns Nothing.
   */
  announceAway(awayText: string): void {

    // The desk says it again after each gap.
    this.withSession((session) => session.announceAway(awayText));
  }

  /**
   * Starts to watch people.
   *
   * @param screenNames The screen names.
   * @returns Nothing.
   */
  watchPeople(screenNames: readonly string[]): void {

    // The desk asks again after each gap.
    this.withSession((session) => session.watchPeople(screenNames));
  }

  /**
   * Does something with a connection that is ready for it.
   *
   * @param action What to do.
   * @returns Nothing.
   */
  private withSession(action: (session: IrcSession) => void): void {

    // During a gap, there is none.
    if (this.session.isPresent) {

      // Do it.
      action(this.session.value);
    }
  }

  /**
   * Opens a connection.
   *
   * @returns Nothing.
   */
  private connect(): void {

    // This attempt replaces the planned one.
    this.clearTimers();

    // Everything goes through the keeper.
    this.session = createPresent(
      new IrcSession(this.request, {
        handleReached: () => this.planner.noteReached(Date.now()),
        handleSignedOn: () => this.processSignedOn(),
        handleSignedOff: (problem, reason) => this.processEnd(problem, reason),
        handleNotice: this.handler.handleNotice,
        handlePresence: this.handler.handlePresence,
      }),
    );
  }

  /**
   * Processes a successful sign-on.
   *
   * @returns Nothing.
   */
  private processSignedOn(): void {

    // Only the first time needs the key.
    const isFirstTime = !this.hasBeenOnServer;

    // From now on, a refusal is a problem of the server.
    this.hasBeenOnServer = true;

    // Lines go through.
    this.isOnServer = true;

    // The name exists now.
    this.request = { ...this.request, isRegistration: false };

    // A connection that breaks at once is no success.
    this.timers.add(setTimeout(() => this.planner.noteSteady(), this.rhythm.steadyAfter));

    // Tell the desk.
    this.handler.handleSignedOn(isFirstTime);
  }

  /**
   * Processes the end of a connection or of an attempt.
   *
   * @param problem What to tell the person.
   * @param reason Why it ended.
   * @returns Nothing.
   */
  private processEnd(problem: Problem, reason: EndReason): void {

    // The connection is gone.
    this.session = ABSENT;

    // Nothing goes through.
    this.isOnServer = false;

    // It has not become steady.
    this.clearTimers();

    // The person wanted it.
    if (this.isOver) {

      // Nobody has to be told.
      return;
    }

    // Trying a wrong password again only makes the server angry.
    if (!this.hasBeenOnServer && isFinalReason(reason)) {

      // The visit ends before it started.
      this.isOver = true;

      // Only the person can help.
      this.handler.handleGivenUp(problem);
    } else {

      // The answer to a registration can be lost although the server has made the name.
      this.request = { ...this.request, canNameExist: this.request.canNameExist || reason === "broken" };

      // Try again after a while.
      this.scheduleAttempt(this.planner.planAfter(reason, Date.now()));

      // Tell the desk.
      this.handler.handleGap(problem);
    }
  }

  /**
   * Plans the next attempt.
   *
   * @param pause The pause before it in milliseconds.
   * @returns Nothing.
   */
  private scheduleAttempt(pause: number): void {

    // There is only one plan.
    this.clearTimers();

    // Wait.
    this.timers.add(setTimeout(() => this.connect(), pause));
  }

  /**
   * Stops all timers.
   *
   * @returns Nothing.
   */
  private clearTimers(): void {

    // Stop and forget each one.
    this.timers.forEach((timer) => this.clearTimer(timer));
  }

  /**
   * Stops one timer.
   *
   * @param timer The timer.
   * @returns Nothing.
   */
  private clearTimer(timer: NodeJS.Timeout): void {

    // Stop it.
    clearTimeout(timer);

    // Forget it.
    this.timers.delete(timer);
  }
}
