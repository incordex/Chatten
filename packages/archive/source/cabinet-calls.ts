/**
 * The calls that Chatten makes to cabinets.
 */

// The payload format comes from Incordex.
import type { ContractPayload } from "@incordex/contract-payload";
import { ABSENT, convertHexadecimalToBytes } from "@incordex/primitives";
import type { ContractValue } from "@incordex/temperature-values";
import { CABINET_BYTECODE } from "./cabinet-bytecode.ts";

/** The compiled cabinet. */
export const CABINET_MODULE = convertHexadecimalToBytes(CABINET_BYTECODE);

/** Creates a payload once its gas limit is known. */
export type PayloadFactory = (gasLimit: bigint) => ContractPayload;

/** What a cabinet can be asked. */
export type CabinetQuestion = "readContentHash" | "readFillingHeight" | "readOwner";

/**
 * Prepares the deployment of a cabinet.
 *
 * @returns The payload, once its gas limit is known.
 */
export function createDeployment(): PayloadFactory {

  // The constructor needs no values.
  return (gasLimit) => ({ kind: "deployment", gasLimit, tokenSymbol: ABSENT, encodedModule: CABINET_MODULE, parameters: [] });
}

/**
 * Prepares the filling of a drawer.
 *
 * @param cabinetAddress The cabinet.
 * @param slot The name of the drawer.
 * @param contentHash The hash of the page.
 * @returns The payload, once its gas limit is known.
 */
export function createFilling(cabinetAddress: string, slot: string, contentHash: string): PayloadFactory {

  // The contract checks the owner and the drawer.
  return (gasLimit) => ({ kind: "method-call", gasLimit, contractAddress: cabinetAddress, methodName: "fill", parameters: [slot, contentHash] });
}

/**
 * Prepares a question to a cabinet.
 *
 * @param cabinetAddress The cabinet.
 * @param question What to ask.
 * @param parameters The values for the question.
 * @returns The payload, once its gas limit is known.
 */
export function createQuestion(cabinetAddress: string, question: CabinetQuestion, parameters: readonly ContractValue[]): PayloadFactory {

  // Questions are free, because nothing is sent to the network.
  return (gasLimit) => ({ kind: "method-call", gasLimit, contractAddress: cabinetAddress, methodName: question, parameters });
}
