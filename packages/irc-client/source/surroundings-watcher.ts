/**
 * Notices when the computer has slept, or has got another network. The old connection is often dead then, and nobody says so.
 */

// The addresses of the computer.
import { type NetworkInterfaceInfo, networkInterfaces } from "node:os";
import type { ConnectionRhythm } from "./connection-rhythm.ts";

/** Separates the addresses. */
const ADDRESS_SEPARATOR = " ";

/**
 * Reads the addresses of one network card.
 *
 * @param cardAddresses What the system tells about the card.
 * @returns The addresses alone.
 */
function readAddresses(cardAddresses: readonly NetworkInterfaceInfo[]): readonly string[] {

  // The other facts change together with the address, or do not matter.
  return cardAddresses.map((cardAddress) => cardAddress.address);
}

/**
 * Lists the addresses of the computer.
 *
 * @returns The addresses of all network cards.
 */
function listAddresses(): readonly string[] {

  // A card without an address counts for nothing.
  return Object.values(networkInterfaces()).flatMap((addresses = []) => readAddresses(addresses));
}

/**
 * Describes the network of the computer.
 *
 * @returns All addresses in one text, which changes together with the network.
 */
export function describeNetwork(): string {

  // The order of the system can change without a reason.
  return listAddresses().toSorted().join(ADDRESS_SEPARATOR);
}

/** Looks at the clock and the network again and again. */
export class SurroundingsWatcher {

  /** Hears about a change. */
  private readonly handleChange: () => void;

  /** The durations. */
  private readonly rhythm: ConnectionRhythm;

  /** Describes the network. */
  private readonly lookAtNetwork: () => string;

  /** The timer. */
  private readonly timer: NodeJS.Timeout;

  /** The time of the last look. The clock of the wall goes on while the computer sleeps. */
  private lastLookAt = Date.now();

  /** The network at the last look. */
  private lastNetwork: string;

  /**
   * Starts to look.
   *
   * @param handleChange Hears about a change.
   * @param rhythm The durations.
   * @param lookAtNetwork Describes the network. Tests use another one.
   */
  constructor(handleChange: () => void, rhythm: ConnectionRhythm, lookAtNetwork: () => string = describeNetwork) {

    // Keep the listener.
    this.handleChange = handleChange;

    // Keep the durations.
    this.rhythm = rhythm;

    // Keep the eyes.
    this.lookAtNetwork = lookAtNetwork;

    // Remember where everything starts.
    this.lastNetwork = lookAtNetwork();

    // Look again and again.
    this.timer = setInterval(() => this.look(), rhythm.lookPause);
  }

  /**
   * Stops to look.
   *
   * @returns Nothing.
   */
  stop(): void {

    // Nothing is noticed after this.
    clearInterval(this.timer);
  }

  /**
   * Looks once.
   *
   * @returns Nothing.
   */
  private look(): void {

    // Read the clock of the wall.
    const now = Date.now();

    // Describe the network.
    const network = this.lookAtNetwork();

    // A look that comes much too late means that the computer has slept.
    const isChanged = now - this.lastLookAt > this.rhythm.sleepAfter || network !== this.lastNetwork;

    // Remember both for the next look.
    this.lastLookAt = now;

    // The next change is a new one.
    this.lastNetwork = network;

    // Most looks find nothing.
    if (isChanged) {

      // Tell it.
      this.handleChange();
    }
  }
}
