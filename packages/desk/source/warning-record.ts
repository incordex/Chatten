/**
 * Warnings. A buddy who was treated badly can warn the sender, and everybody sees the level for a while.
 */

/** How much one warning raises the level, in percent. */
const PERCENT_PER_WARNING = 10;

/** The highest level. */
const MAXIMUM_WARNING_LEVEL = 100;

/** After this time a warning is forgiven. */
const WARNING_LIFETIME_IN_MILLISECONDS = 3_600_000;

/** The time before everything else. */
const NEVER = 0;

/** Counts the warnings of the person at this computer, and decides who may warn whom. */
export class WarningRecord {

  /** When the person was warned. */
  private warningTimes: readonly number[] = [];

  /** When each buddy last received a message from the person. */
  private readonly sentTimes = new Map<string, number>();

  /** When each buddy last sent a message to the person. */
  private readonly receivedTimes = new Map<string, number>();

  /** When each buddy last warned the person. */
  private readonly warnedByTimes = new Map<string, number>();

  /** When the person last warned each buddy. */
  private readonly givenTimes = new Map<string, number>();

  /**
   * Computes the current level.
   *
   * @returns The level in percent.
   */
  computeLevel(): number {

    // Old warnings do not count any more.
    return Math.min(this.countRecentWarnings() * PERCENT_PER_WARNING, MAXIMUM_WARNING_LEVEL);
  }

  /**
   * Notes that the person wrote to a buddy.
   *
   * @param accountName The buddy.
   * @returns Nothing.
   */
  noteSentMessage(accountName: string): void {

    // The buddy may answer with a warning.
    this.sentTimes.set(accountName, performance.now());
  }

  /**
   * Notes that a buddy wrote to the person.
   *
   * @param accountName The buddy.
   * @returns Nothing.
   */
  noteReceivedMessage(accountName: string): void {

    // The person may answer with a warning.
    this.receivedTimes.set(accountName, performance.now());
  }

  /**
   * Warns a buddy, if that is fair.
   *
   * @param accountName The buddy.
   * @returns True when the buddy wrote something since the last warning.
   */
  giveWarning(accountName: string): boolean {

    // Each warning needs a message of its own.
    const isFair = (this.receivedTimes.get(accountName) ?? NEVER) > (this.givenTimes.get(accountName) ?? NEVER);

    // Remember the warning.
    this.givenTimes.set(accountName, performance.now());

    // The caller sends the warning.
    return isFair;
  }

  /**
   * Receives a warning, if it is fair.
   *
   * @param accountName The buddy who warns.
   * @returns True when the warning counts.
   */
  receiveWarning(accountName: string): boolean {

    // Nobody can warn a person who did not write to them.
    const isFair = (this.sentTimes.get(accountName) ?? NEVER) > (this.warnedByTimes.get(accountName) ?? NEVER);

    // Remember the warning of this buddy.
    this.warnedByTimes.set(accountName, performance.now());

    // Only fair warnings raise the level.
    this.warningTimes = isFair ? [...this.warningTimes, Date.now()] : this.warningTimes;

    // The caller tells the person.
    return isFair;
  }

  /**
   * Counts the warnings that are not forgiven yet.
   *
   * @returns The number of warnings.
   */
  private countRecentWarnings(): number {

    // Compare each warning with the clock.
    return this.warningTimes.filter((warningTime) => Date.now() - warningTime < WARNING_LIFETIME_IN_MILLISECONDS).length;
  }
}
