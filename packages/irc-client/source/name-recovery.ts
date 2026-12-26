/**
 * Takes the own screen name back from an older connection that the server still believes in.
 *
 * Ergo lets the same account join itself, so nothing of this happens there. Other servers refuse the name until the
 * older connection is gone. The session then signs on under another name for a moment, and asks the service for names.
 */

// The shared tools.
import { normalizeScreenName } from "@chatten/foundation";
import { readElement } from "@incordex/primitives";
import { formatIrcLine } from "./irc-line.ts";

/** Asks another computer of the same person whether it is there. */
export const ALIVE_QUESTION = "chatten-alive?";

/** The answer to it. */
export const ALIVE_ANSWER = "chatten-alive!";

/** The service that gives out names. */
const NAME_SERVICE = "NickServ";

/** The words for the same wish. Atheme knows the first and the third one, and Anope the second one. */
const TAKING_WORDS = ["REGAIN", "RECOVER", "GHOST"] as const;

/** So much of the name stays. Together with the number, every server accepts the length. */
const KEPT_NAME_LENGTH = 5;

/** Stands between the name and the number. */
const NUMBER_SEPARATOR = "_";

/** The smallest number behind a name for the moment. */
const SMALLEST_NUMBER = 100;

/** How many numbers there are. */
const NUMBER_COUNT = 900;

/** The start of a list. */
const FIRST_POSITION = 0;

/** The next element. */
const ONE_STEP = 1;

/** Hears how it went. */
export interface NameRecoveryHandler {

  /** The server has given the name back. */
  readonly handleRecovered: () => void;

  /** The name stays with somebody else. */
  readonly handleFailed: (isOtherComputerAlive: boolean) => void;
}

/**
 * Creates a name for the moment. Nobody else gets to see it.
 *
 * @param screenName The own screen name.
 * @returns The other name.
 */
export function createSpareName(screenName: string): string {

  // Chance keeps two computers apart.
  return `${screenName.slice(FIRST_POSITION, KEPT_NAME_LENGTH)}${NUMBER_SEPARATOR}${SMALLEST_NUMBER + Math.floor(Math.random() * NUMBER_COUNT)}`;
}

/** One try to get the name back. */
export class NameRecovery {

  /** The own screen name. */
  private readonly screenName: string;

  /** Sends a line. */
  private readonly writeLine: (lineText: string) => void;

  /** Hears how it went. */
  private readonly handler: NameRecoveryHandler;

  /** The pause after each step in milliseconds. */
  private readonly pause: number;

  /** The lines of all steps. */
  private readonly steps: readonly (readonly string[])[];

  /** The next step. */
  private nextPosition = FIRST_POSITION;

  /** The timer of the next step. */
  private readonly timers = new Set<NodeJS.Timeout>();

  /**
   * Prepares everything.
   *
   * @param screenName The own screen name.
   * @param isHolderAsked Whether another living computer may keep the name.
   * @param pause The pause after each step in milliseconds.
   * @param writeLine Sends a line.
   * @param handler Hears how it went.
   */
  constructor(screenName: string, isHolderAsked: boolean, pause: number, writeLine: (lineText: string) => void, handler: NameRecoveryHandler) {

    // Keep the name.
    this.screenName = screenName;

    // Keep the pause.
    this.pause = pause;

    // Keep the way to the server.
    this.writeLine = writeLine;

    // Keep the listener.
    this.handler = handler;

    // Ask politely first, unless the person has decided already. The last step leaves time for the last answer.
    this.steps = [...(isHolderAsked ? [[formatIrcLine("NOTICE", [screenName], ALIVE_QUESTION)]] : []), ...this.listTakingSteps(), [this.askForName()]];
  }

  /**
   * Starts with the first step.
   *
   * @returns Nothing.
   */
  start(): void {

    // The others follow by themselves.
    this.runNextStep();
  }

  /**
   * Stops, because the connection ends.
   *
   * @returns Nothing.
   */
  stop(): void {

    // Stop and forget the timer.
    this.timers.forEach((timer) => {

      // There is only one.
      this.timers.delete(timer);

      // Stop it.
      clearTimeout(timer);
    });
  }

  /**
   * Processes a new name that the server has confirmed.
   *
   * @param nickname The name.
   * @returns Nothing.
   */
  processNewName(nickname: string): void {

    // Services can also give out other names.
    if (normalizeScreenName(nickname) === normalizeScreenName(this.screenName)) {

      // Nothing else is needed.
      this.stop();

      // Go on with the sign-on.
      this.handler.handleRecovered();
    }
  }

  /**
   * Processes the answer of another computer of the same person.
   *
   * @returns Nothing.
   */
  processAnswer(): void {

    // A person who sits here has decided already, and never asks.
    this.stop();

    // The other computer keeps the name.
    this.handler.handleFailed(true);
  }

  /**
   * Lists the steps that take the name.
   *
   * @returns The lines of each step.
   */
  private listTakingSteps(): readonly (readonly string[])[] {

    // The name can be free since the last step. No line contains a password.
    return TAKING_WORDS.map((word) => [this.askForName(), formatIrcLine("PRIVMSG", [NAME_SERVICE], `${word} ${this.screenName}`)]);
  }

  /**
   * Creates the line that asks for the name.
   *
   * @returns The line.
   */
  private askForName(): string {

    // The server answers with the same command, or with a refusal.
    return `NICK ${this.screenName}`;
  }

  /**
   * Does the next step, or gives up after the last one.
   *
   * @returns Nothing.
   */
  private runNextStep(): void {

    // The older connection ends on the server alone after some minutes.
    if (this.nextPosition === this.steps.length) {

      // The keeper tries again later.
      this.handler.handleFailed(false);
    } else {

      // Send the lines.
      this.writeLines(readElement(this.steps, this.nextPosition));

      // Go on with the next one.
      this.nextPosition += ONE_STEP;

      // Wait for the answer of the server.
      this.timers.add(setTimeout(() => this.runNextStep(), this.pause));
    }
  }

  /**
   * Sends the lines of a step.
   *
   * @param lines The lines.
   * @returns Nothing.
   */
  private writeLines(lines: readonly string[]): void {

    // Keep the order.
    lines.forEach((line) => this.writeLine(line));
  }
}
