/**
 * A network that breaks on purpose. It stands between a program and a server, and passes everything on until a test cuts it.
 */

// The native sockets.
import { type AddressInfo, connect, createServer, type Socket } from "node:net";
import { LOCAL_HOST } from "./incordex-world.ts";

/** The system chooses a free port. */
const ANY_PORT = 0;

/** The number of connections at the start. */
const NO_CONNECTIONS = 0;

/** One more. */
const ONE_CONNECTION = 1;

/** The start of a list. */
const FIRST_POSITION = 0;

/** What happens to the lines. */
type NetworkState = "working" | "frozen" | "missing";

/** One connection through the network. */
interface Cable {

  /** The two ends: the program and the server. */
  readonly ends: readonly [Socket, Socket];

  /** What waits during a freeze. Each function delivers one piece. */
  readonly waitingPieces: (() => void)[];

  /** Whether both ends believe in a connection that no longer exists. */
  isDead: boolean;
}

/** A network between a program and a server. */
export class BreakableNetwork {

  /** Where the program connects to. */
  port = ANY_PORT;

  /** How many connections the program has tried. */
  connectionCount = NO_CONNECTIONS;

  /** What happens to the lines. */
  private state: NetworkState = "working";

  /** The present connections. */
  private readonly cables = new Set<Cable>();

  /** Accepts the program. */
  private readonly listener = createServer((programEnd) => this.accept(programEnd));

  /** The port of the server. */
  private readonly serverPort: number;

  /**
   * Creates a network. It works after `open`.
   *
   * @param serverPort The port of the server on this computer.
   */
  constructor(serverPort: number) {

    // Keep the port.
    this.serverPort = serverPort;
  }

  /**
   * Opens the network.
   *
   * @returns A promise of the network itself.
   */
  open(): Promise<this> {

    // The system reports the port later.
    return new Promise((resolve) => {

      // Only this computer can connect.
      this.listener.listen(ANY_PORT, LOCAL_HOST, () => {

        // Tell where it is.
        this.port = (this.listener.address() as AddressInfo).port;

        // It is ready.
        resolve(this);
      });
    });
  }

  /**
   * Cuts every connection. Both sides notice it at once.
   *
   * @returns Nothing.
   */
  cut(): void {

    // Hang up at both ends.
    this.listEnds().forEach((end) => end.destroy());
  }

  /**
   * Lets every connection die without a word, as a router does that has lost its memory. New connections work.
   *
   * @returns Nothing.
   */
  killSilently(): void {

    // Nothing arrives anywhere from now on.
    this.cables.forEach((cable) => {

      // Both ends stay open.
      cable.isDead = true;
    });
  }

  /**
   * Stops all lines, also on new connections.
   *
   * @returns Nothing.
   */
  freeze(): void {

    // Collect everything.
    this.state = "frozen";
  }

  /**
   * Takes the network away. Nobody can connect.
   *
   * @returns Nothing.
   */
  takeAway(): void {

    // Refuse everybody.
    this.state = "missing";

    // Nobody stays connected.
    this.cut();
  }

  /**
   * Repairs the network, and delivers what has waited.
   *
   * @returns Nothing.
   */
  repair(): void {

    // Pass everything on.
    this.state = "working";

    // Deliver the old pieces first.
    this.deliverAll(this.takeWaitingPieces());
  }

  /**
   * Delivers what has waited.
   *
   * @param deliveries The functions that deliver one piece each.
   * @returns Nothing.
   */
  private deliverAll(deliveries: readonly (() => void)[]): void {

    // Keep the order.
    deliveries.forEach((deliver) => deliver());
  }

  /**
   * Takes out what has waited during a freeze.
   *
   * @returns Functions that deliver one piece each.
   */
  private takeWaitingPieces(): readonly (() => void)[] {

    // Empty the list of each cable.
    return Array.from(this.cables).flatMap((cable) => cable.waitingPieces.splice(FIRST_POSITION));
  }

  /**
   * Closes the network.
   *
   * @returns Nothing.
   */
  close(): void {

    // Nobody comes any more.
    this.listener.close();

    // Nobody stays.
    this.cut();
  }

  /**
   * Accepts a program.
   *
   * @param programEnd The end of the program.
   * @returns Nothing.
   */
  private accept(programEnd: Socket): void {

    // Count every attempt.
    this.connectionCount += ONE_CONNECTION;

    // Nobody gets through a missing network.
    if (this.state === "missing") {

      // Hang up.
      programEnd.destroy();

      // There is no cable.
      return;
    }

    // Go on to the server.
    const serverEnd = connect({ host: LOCAL_HOST, port: this.serverPort });

    // Lay the cable.
    const cable: Cable = { ends: [programEnd, serverEnd], waitingPieces: [], isDead: false };

    // Remember it.
    this.cables.add(cable);

    // Carry what the program says.
    this.join(cable, programEnd, serverEnd);

    // Carry what the server says.
    this.join(cable, serverEnd, programEnd);
  }

  /**
   * Carries everything from one end to the other.
   *
   * @param cable The connection.
   * @param source The end that speaks.
   * @param target The end that listens.
   * @returns Nothing.
   */
  private join(cable: Cable, source: Socket, target: Socket): void {

    // Each piece depends on the state of this moment.
    source.on("data", (piece) => {

      // A frozen network keeps it.
      if (this.state === "frozen") {

        // Deliver it after the repair.
        cable.waitingPieces.push(() => target.write(piece));
      } else if (!cable.isDead) {

        // Pass it on.
        target.write(piece);
      }
    });

    // Both ends report the end, so the reason does not matter.
    source.on("error", () => source.destroy());

    // The other side hears it too, unless the cable is dead.
    source.on("close", () => {

      // Forget the cable.
      this.cables.delete(cable);

      // A dead cable tells nobody.
      if (!cable.isDead) {

        // Hang up.
        target.destroy();
      }
    });
  }

  /**
   * Lists the ends of all cables.
   *
   * @returns The sockets.
   */
  private listEnds(): readonly Socket[] {

    // Each cable has two.
    return Array.from(this.cables).flatMap((cable) => cable.ends);
  }
}
