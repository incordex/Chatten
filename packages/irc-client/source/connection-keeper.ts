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
import { describeNetwork, SurroundingsWatcher } from "./surroundings-watcher.ts";

/** The pause of an attempt that may start at once. */
const NO_PAUSE = 0;

/** Receives what happens during a visit. */
export interface ConnectionKeeperHandler extends Pick<IrcSessionHandler, "handleNotice" | "handlePresence" | "handleSteadiness" | "handlePersistence"> {

  /** The person is on the server. This happens again after each gap, and only the first time is the first one. */
  readonly handleSignedOn: (isFirstTime: boolean) => void;

  /** The connection is gone, or an attempt failed. The keeper tries again by itself. */
  readonly handleGap: (problem: Problem, reason: EndReason) => void;

  /** The next attempt is planned, for a time in milliseconds since 1970. */
  readonly handlePlan: (nextAttemptAt: number) => void;

  /** An attempt starts. */
  readonly handleAttempt: () => void;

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

  /** A second connection, while the first one does not answer. */
  private spareSession: Optional<IrcSession> = ABSENT;

  /** Notices when the computer has slept or has got another network. */
  private readonly surroundingsWatcher: SurroundingsWatcher;

  /** Whether the server knows the person at the moment. */
  private isOnServer = false;

  /** Whether the password has worked during this visit. */
  private hasBeenOnServer: boolean;

  /** Whether the visit is over. */
  private isOver = false;

  /**
   * Starts a visit.
   *
   * @param request Who wants to be where.
   * @param handler Receives what happens.
   * @param rhythm The durations.
   * @param lookAtNetwork Describes the network of the computer. Tests use another one.
   */
  constructor(request: SignOnRequest, handler: ConnectionKeeperHandler, rhythm: ConnectionRhythm = STANDARD_RHYTHM, lookAtNetwork: () => string = describeNetwork) {

    // Keep the request.
    this.request = request;

    // A visit can go on after the program has crashed.
    this.hasBeenOnServer = request.hasWorked;

    // Keep the handler.
    this.handler = handler;

    // Keep the durations.
    this.rhythm = rhythm;

    // Plan with them.
    this.planner = new AttemptPlanner(rhythm);

    // The computer can sleep or move at any time.
    this.surroundingsWatcher = new SurroundingsWatcher(() => this.processNewSurroundings(), rhythm, lookAtNetwork);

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

    // Nobody has to look any more.
    this.surroundingsWatcher.stop();

    // The second connection ends too.
    this.endSpareSession();

    // Say goodbye, also in the middle of an attempt.
    this.withSession((session) => session.signOff());
  }

  /**
   * Tries again without waiting for the next planned attempt.
   *
   * @param isByHand Whether the person wants it. Then another computer of the same person loses the name.
   * @returns Nothing.
   */
  connectNow(isByHand: boolean): void {

    // A connection or an attempt is better than a new one.
    if (!this.session.isPresent && !this.isOver) {

      // This holds until the person is signed on.
      this.request = { ...this.request, isByHand: this.request.isByHand || isByHand };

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

    // Nobody has to count down any more.
    this.handler.handleAttempt();

    // Everything goes through the keeper.
    this.session = createPresent(this.openSession());
  }

  /**
   * Opens a session that tells the keeper everything.
   *
   * @returns The session.
   */
  private openSession(): IrcSession {

    // The name is needed inside, because two sessions can be open.
    const session: IrcSession = new IrcSession(
      this.request,
      {
        handleReached: () => this.planner.noteReached(Date.now()),
        handleSignedOn: () => this.processSignedOn(session),
        handleSignedOff: (problem, reason) => this.processSignedOff(session, problem, reason),
        handleNotice: this.handler.handleNotice,
        handlePresence: this.handler.handlePresence,
        handlePersistence: this.handler.handlePersistence,
        handleSteadiness: (isSteady) => this.processSteadiness(session, isSteady),
        handleSilence: () => this.processSilence(session),
      },
      this.rhythm,
    );

    // Return it.
    return session;
  }

  /**
   * Checks the connection after the computer has slept or has got another network.
   *
   * @returns Nothing.
   */
  private processNewSurroundings(): void {

    // An old connection has often died without a word.
    if (this.isOnServer) {

      // The answer shows whether it lives.
      this.withSession((session) => session.probe());
    } else {

      // The server can be in reach again.
      this.connectNow(false);
    }
  }

  /**
   * Notes whether the server answers in time.
   *
   * @param session The session.
   * @param isSteady Whether it does.
   * @returns Nothing.
   */
  private processSteadiness(session: IrcSession, isSteady: boolean): void {

    // The second connection has no say yet.
    if (this.isPresentSession(session)) {

      // Tell the desk.
      this.handler.handleSteadiness(isSteady);

      // The first connection lives after all, so the second one is not needed.
      if (isSteady) {

        // The other side sees nothing of this.
        this.endSpareSession();
      }
    }
  }

  /**
   * Opens a second connection while the first one does not answer. A wrong alarm costs nothing this way.
   *
   * @param session The silent session.
   * @returns Nothing.
   */
  private processSilence(session: IrcSession): void {

    // One second connection is enough, and the limits of the server count for it too.
    if (this.isPresentSession(session) && !this.spareSession.isPresent && this.planner.planNow(Date.now()) === NO_PAUSE) {

      // The first one stays until the second one is ready.
      this.spareSession = createPresent(this.openSession());
    }
  }

  /**
   * Ends the second connection.
   *
   * @returns Nothing.
   */
  private endSpareSession(): void {

    // Forget it first, so that its end means nothing.
    const { spareSession } = this;

    // There is room for another one.
    this.spareSession = ABSENT;

    // Most of the time there is none.
    if (spareSession.isPresent) {

      // Say goodbye.
      spareSession.value.signOff();
    }
  }

  /**
   * Checks whether a session is the one that counts.
   *
   * @param session The session.
   * @returns False for the second one, and for one that was replaced.
   */
  private isPresentSession(session: IrcSession): boolean {

    // Compare the objects.
    return this.session.isPresent && this.session.value === session;
  }

  /**
   * Checks whether a session is the second one.
   *
   * @param session The session.
   * @returns True while it is not needed yet.
   */
  private isSpareSession(session: IrcSession): boolean {

    // Compare the objects.
    return this.spareSession.isPresent && this.spareSession.value === session;
  }

  /**
   * Lets the second connection take the place of the first one.
   *
   * @returns Nothing.
   */
  private promoteSpareSession(): void {

    // Remember the old one.
    const oldSession = this.session;

    // Lines go to the new one.
    this.session = this.spareSession;

    // There is room for another one.
    this.spareSession = ABSENT;

    // The old one has not become steady.
    this.clearTimers();

    // It can be gone already.
    if (oldSession.isPresent) {

      // Nobody hears about its end.
      oldSession.value.signOff();
    }
  }

  /**
   * Processes a successful sign-on.
   *
   * @param session The session that is ready.
   * @returns Nothing.
   */
  private processSignedOn(session: IrcSession): void {

    // The second connection was quicker than the answer of the first one.
    if (this.isSpareSession(session)) {

      // It is the first one now.
      this.promoteSpareSession();
    }

    // Only the first time needs the key.
    const isFirstTime = !this.hasBeenOnServer;

    // From now on, a refusal is a problem of the server.
    this.hasBeenOnServer = true;

    // Lines go through.
    this.isOnServer = true;

    // The name exists now, and later attempts are not the wish of the person.
    this.request = { ...this.request, isRegistration: false, isByHand: false };

    // A connection that breaks at once is no success.
    this.timers.add(setTimeout(() => this.planner.noteSteady(), this.rhythm.steadyAfter));

    // Tell the desk.
    this.handler.handleSignedOn(isFirstTime);
  }

  /**
   * Processes the end of a session. Only the one that counts makes a gap.
   *
   * @param session The session.
   * @param problem What to tell the person.
   * @param reason Why it ended.
   * @returns Nothing.
   */
  private processSignedOff(session: IrcSession, problem: Problem, reason: EndReason): void {

    // The second one was only a try.
    if (this.isSpareSession(session)) {

      // The first one goes on, and gives up by itself later.
      this.spareSession = ABSENT;
    } else if (this.isPresentSession(session)) {

      // A replaced one ends without a word.
      this.processEnd(problem, reason);
    }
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

      // Nobody has to look any more.
      this.surroundingsWatcher.stop();

      // Only the person can help.
      this.handler.handleGivenUp(problem);
    } else {

      // The answer to a registration can be lost although the server has made the name.
      this.request = { ...this.request, canNameExist: this.request.canNameExist || reason === "broken" };

      // Tell the desk before anything new happens.
      this.handler.handleGap(problem, reason);

      // A second connection may be on its way already.
      if (this.spareSession.isPresent) {

        // It is the next attempt.
        this.promoteSpareSession();

        // It is running already.
        this.handler.handleAttempt();
      } else {

        // Try again after a while.
        this.scheduleAttempt(this.planner.planAfter(reason, Date.now()));
      }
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

    // The windows count down to this moment.
    this.handler.handlePlan(Date.now() + pause);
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
