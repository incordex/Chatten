/**
 * Decides whom the buddy list shows as online, and when a door opens or closes.
 *
 * The courier knows at once who can be reached. The list waits a little, because most people who vanish are back
 * within seconds, and nobody wants to hear two doors for that.
 */

// A safe way to read a map.
import { lookUp } from "@incordex/primitives";

/** Nobody waits. */
const NO_TIMERS = 0;

/** Hears about a door. */
export type DoorListener = (accountName: string, isOpen: boolean, isQuiet: boolean) => void;

/** Keeps the doors. */
export class DoorKeeper {

  /** Hears about a door. */
  private readonly handleDoor: DoorListener;

  /** How long somebody who has vanished is still shown, in milliseconds. */
  private readonly pause: number;

  /** Who is shown as online. */
  private readonly shownNames = new Set<string>();

  /** The doors that close soon, by name. */
  private readonly closingTimers = new Map<string, NodeJS.Timeout>();

  /** Who was shown before the own gap, and has not been seen again yet. */
  private readonly doubtfulNames = new Set<string>();

  /** The timer after which the doubts count. While it runs, no door makes a sound. */
  private readonly settlingTimers = new Set<NodeJS.Timeout>();

  /**
   * Prepares the keeper.
   *
   * @param pause How long somebody who has vanished is still shown, in milliseconds.
   * @param handleDoor Hears about a door.
   */
  constructor(pause: number, handleDoor: DoorListener) {

    // Keep the pause.
    this.pause = pause;

    // Keep the listener.
    this.handleDoor = handleDoor;
  }

  /**
   * Tells whether the list shows somebody as online.
   *
   * @param accountName The name in lower case.
   * @returns True until the door is closed.
   */
  isShown(accountName: string): boolean {

    // The other sets only tell what happens next.
    return this.shownNames.has(accountName);
  }

  /**
   * Notes that somebody is there.
   *
   * @param accountName The name in lower case.
   * @returns Nothing.
   */
  welcome(accountName: string): void {

    // The person is back in time.
    this.keepOpen(accountName);

    // There is no doubt any more.
    this.doubtfulNames.delete(accountName);

    // Most people who come back are still shown.
    if (!this.shownNames.has(accountName)) {

      // Open the door.
      this.shownNames.add(accountName);

      // After an own gap, nobody really arrives.
      this.handleDoor(accountName, true, this.settlingTimers.size > NO_TIMERS);
    }
  }

  /**
   * Notes that somebody has vanished.
   *
   * @param accountName The name in lower case.
   * @returns Nothing.
   */
  letGo(accountName: string): void {

    // Keep one timer for each person.
    this.keepOpen(accountName);

    // Give the person the time to come back.
    this.closingTimers.set(
      accountName,
      setTimeout(() => this.closeDoor(accountName, false), this.pause),
    );
  }

  /**
   * Stops all doors, because the own connection is gone and nobody knows anything.
   *
   * @returns Nothing.
   */
  freeze(): void {

    // The list keeps its last state.
    this.keepAllOpen();

    // Doubts have to wait for the next connection.
    this.stopSettling();
  }

  /**
   * Waits for everybody again after an own gap.
   *
   * @returns Nothing.
   */
  settle(): void {

    // Start from the last state.
    this.freeze();

    // Everybody has to be seen again.
    this.doubtAll();

    // Whoever is not seen in time has left during the gap.
    this.settlingTimers.add(setTimeout(() => this.finishSettling(), this.pause));
  }

  /**
   * Doubts everybody who is shown.
   *
   * @returns Nothing.
   */
  private doubtAll(): void {

    // Each one has to be seen again.
    this.shownNames.forEach((accountName) => this.doubtfulNames.add(accountName));
  }

  /**
   * Closes the doors of everybody who was not seen again.
   *
   * @returns Nothing.
   */
  private finishSettling(): void {

    // They left during the gap, so nobody hears it.
    this.closeDoubtfulDoors();

    // From now on, doors make sounds again.
    this.stopSettling();
  }

  /**
   * Ends the waiting after an own gap.
   *
   * @returns Nothing.
   */
  private stopSettling(): void {

    // The next gap starts new doubts.
    this.doubtfulNames.clear();

    // Nobody waits any more.
    this.clearSettlingTimers();

    // Doors make sounds again.
    this.settlingTimers.clear();
  }

  /**
   * Keeps a door open that would close soon.
   *
   * @param accountName The name in lower case.
   * @returns Nothing.
   */
  private keepOpen(accountName: string): void {

    // Most doors do not close.
    const timer = lookUp(this.closingTimers, accountName);

    // Only one timer runs for each door.
    if (timer.isPresent) {

      // Stop it.
      clearTimeout(timer.value);

      // Forget it.
      this.closingTimers.delete(accountName);
    }
  }

  /**
   * Keeps all doors open that would close soon.
   *
   * @returns Nothing.
   */
  private keepAllOpen(): void {

    // The own gap says nothing about the others.
    this.closingTimers.forEach((_timer, accountName) => this.keepOpen(accountName));
  }

  /**
   * Closes the doors of everybody who has not been seen again.
   *
   * @returns Nothing.
   */
  private closeDoubtfulDoors(): void {

    // Nobody hears it.
    this.doubtfulNames.forEach((accountName) => this.closeDoor(accountName, true));
  }

  /**
   * Stops the timer after an own gap.
   *
   * @returns Nothing.
   */
  private clearSettlingTimers(): void {

    // There is one timer at most.
    this.settlingTimers.forEach((timer) => clearTimeout(timer));
  }

  /**
   * Closes a door.
   *
   * @param accountName The name in lower case.
   * @param isQuiet Whether nobody hears it.
   * @returns Nothing.
   */
  private closeDoor(accountName: string, isQuiet: boolean): void {

    // The timer has done its work.
    this.closingTimers.delete(accountName);

    // Only an open door can close.
    if (this.shownNames.delete(accountName)) {

      // Tell it.
      this.handleDoor(accountName, false, isQuiet);
    }
  }
}
