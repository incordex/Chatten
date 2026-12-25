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

/** Talks to one node. */
export class NodeConnection {

  /** Where the node answers. */
  private readonly address: NetworkAddress;

  /**
   * Creates the connection without opening it.
   *
   * @param address Where the node answers.
   */
  constructor(address: NetworkAddress) {

    // Each question connects on its own.
    this.address = address;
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

    // All problems look the same from here.
    const failure = new ArchiveFailure("unreachable", `No Incordex node answers at ${this.address.host}:${this.address.port}.`);

    // The connection reports its events through functions.
    return new Promise<Uint8Array>((resolve, reject) => {

      // Do not wait forever.
      const limitTimer = setTimeout(() => reject(failure), ANSWER_LIMIT_IN_MILLISECONDS);

      // Open the connection.
      const openedConnection = openConnection(
        this.address,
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
