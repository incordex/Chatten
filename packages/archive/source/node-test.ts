/**
 * Finds out whether an Incordex node answers.
 */

// The connection and the problems.
import { createProblem, NO_PROBLEM, type Problem } from "@chatten/foundation";
import type { NetworkAddress } from "@incordex/transport";
import { ArchiveFailure } from "./archive-failure.ts";
import { NodeConnection } from "./node-connection.ts";

/**
 * Asks a node for its state.
 *
 * @param address Where the node answers.
 * @returns The problem. Its text is empty when the node answers.
 */
export async function testNode(address: NetworkAddress): Promise<Problem> {

  // The connection reports problems with an error.
  try {

    // Every node knows its state.
    await new NodeConnection(address).ask({ kind: "status-request" }, "status");

    // The node fits.
    return NO_PROBLEM;
  } catch (failure) {

    // A node that answers in another way has another version.
    return failure instanceof ArchiveFailure && failure.kind === "refused"
      ? createProblem("This Incordex node has another version than Chatten.", "servers")
      : createProblem("No Incordex node answers there. You can chat without it, and your chats are saved as soon as it answers.", "servers");
  }
}
