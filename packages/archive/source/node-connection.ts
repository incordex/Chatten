/**
 * Asks a running Incordex node.
 */

// The protocol and the transport come from Incordex.
import {
  decodeInterfaceResponse,
  encodeInterfaceRequest,
  type InterfaceRequest,
  type InterfaceResponse,
  MAXIMUM_INTERFACE_MESSAGE_BYTE_LENGTH,
} from "@incordex/interface-protocol";
import { ABSENT, type Optional } from "@incordex/primitives";
import { type NetworkAddress, openConnection } from "@incordex/transport";
import { ArchiveFailure } from "./archive-failure.ts";

/** A node that needs longer than this is not usable. */
const ANSWER_LIMIT_IN_MILLISECONDS = 15_000;

/** The response of a certain kind. */
type ResponseOfKind<Kind extends InterfaceResponse["kind"]> = Extract<InterfaceResponse, Record<"kind", Kind>>;

/**
 * Tells whether a response has the expected kind.
 *
 * @param response The response.
 * @param expectedKind The expected kind.
 * @returns True when the kind is the expected one.
 */
function isOfKind<Kind extends InterfaceResponse["kind"]>(response: InterfaceResponse, expectedKind: Kind): response is ResponseOfKind<Kind> {

  // Every response names its kind.
  return response.kind === expectedKind;
}

/** The highest block when nothing is known yet. */
const NO_HEIGHT = 0;

/** The own node may be one block behind, because both nodes hear about a block at slightly different times. */
const ALLOWED_DELAY = 1;

/** Finds the own node of this computer, if it knows a certain block. */
export type NearNodeFinder = (leastHeight: number) => Optional<NetworkAddress>;

/** Talks to one node. */
export class NodeConnection {

  /** Where the node of the settings answers. */
  private readonly address: NetworkAddress;

  /** Finds the own node of this computer. */
  private readonly findNearNode: NearNodeFinder;

  /** The own node, while it is used. */
  private nearNode: Optional<NetworkAddress> = ABSENT;

  /**
   * Creates the connection without opening it.
   *
   * @param address Where the node of the settings answers.
   * @param findNearNode Finds the own node of this computer.
   */
  constructor(address: NetworkAddress, findNearNode: NearNodeFinder = () => ABSENT) {

    // Each question connects on its own.
    this.address = address;

    // Most computers have no node of their own.
    this.findNearNode = findNearNode;
  }

  /**
   * Chooses the node for the next questions. The own node checks every answer, so it is better as soon as it knows all blocks.
   *
   * @param knownHeight The newest block that is known.
   * @param hasFailed Whether the present node did not answer.
   * @returns Nothing.
   */
  chooseNode(knownHeight: number, hasFailed: boolean): void {

    // The node of the settings tells how long the chain is.
    if (knownHeight === NO_HEIGHT && !hasFailed) {

      // Begin there.
      this.nearNode = ABSENT;
    } else if (hasFailed) {

      // Try the other one. It is better than nothing, even when it is behind.
      this.nearNode = this.nearNode.isPresent ? ABSENT : this.findNearNode(NO_HEIGHT);
    } else {

      // Prefer the own node.
      this.nearNode = this.findNearNode(knownHeight - ALLOWED_DELAY);
    }
  }

  /**
   * Asks the node.
   *
   * @param request The question.
   * @param expectedKind The kind of the answer.
   * @returns The answer. The promise rejects with an archive failure when there is none.
   */
  async ask<Kind extends InterfaceResponse["kind"]>(request: InterfaceRequest, expectedKind: Kind): Promise<ResponseOfKind<Kind>> {

    // Exchange one message in each direction.
    const response = decodeInterfaceResponse(await this.exchangeMessages(encodeInterfaceRequest(request)));

    // Another kind of answer is a refusal, or a sign of different versions.
    if (!isOfKind(response, expectedKind)) {

      // Pass the explanation on.
      throw new ArchiveFailure("refused", response.kind === "failure" ? response.explanation : "The Incordex node has another version than Chatten.");
    }

    // Return the answer.
    return response;
  }

  /**
   * Sends one message and waits for one message.
   *
   * @param message The message to send.
   * @returns The received message.
   */
  private exchangeMessages(message: Uint8Array): Promise<Uint8Array> {

    // The choice can change during the question.
    const address = this.nearNode.isPresent ? this.nearNode.value : this.address;

    // All problems look the same from here.
    const failure = new ArchiveFailure("unreachable", `No Incordex node answers at ${address.host}:${address.port}.`);

    // The connection reports its events through functions.
    return new Promise<Uint8Array>((resolve, reject) => {

      // Do not wait forever.
      const limitTimer = setTimeout(() => reject(failure), ANSWER_LIMIT_IN_MILLISECONDS);

      // Open the connection.
      const openedConnection = openConnection(
        address,
        (connection) => {

          // Send the question at once.
          connection.sendMessage(message);

          // The first message is the answer. Closing later has no effect any more.
          return {
            handleMessage: (answer) => {

              // The answer is in time.
              clearTimeout(limitTimer);

              // Hand the answer over.
              resolve(answer);

              // Nothing else is needed.
              connection.close();
            },
            handleClose: () => {

              // The time does not matter any more.
              clearTimeout(limitTimer);

              // This has no effect after an answer.
              reject(failure);
            },
          };
        },
        MAXIMUM_INTERFACE_MESSAGE_BYTE_LENGTH,
      );

      // The most common problem is that no node is running.
      openedConnection.catch(() => {

        // The time does not matter any more.
        clearTimeout(limitTimer);

        // Report the problem.
        reject(failure);
      });
    });
  }
}
