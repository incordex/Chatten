/**
 * The abilities of IRC servers.
 */

// Problems for people.
import { createProblem } from "@chatten/foundation";
import { readElement } from "@incordex/primitives";

/** What the server must be able to do. Without these, nobody could be sure who writes. */
const REQUIRED_CAPABILITIES: readonly string[] = ["sasl", "account-tag"];

/** The question for the abilities, with the version of the negotiation. */
export const CAPABILITY_QUESTION = "CAP LS 302";

/** Marks a list of capabilities that goes on in the next line. */
export const CONTINUATION_MARK = "*";

/** Separates the name of a capability from its value. */
const CAPABILITY_VALUE_SEPARATOR = "=";

/** The start of a list. */
const FIRST_POSITION = 0;

/** Explains a server that cannot prove who somebody is. */
export const MISSING_ABILITIES = createProblem("This IRC server cannot confirm screen names. Chatten needs a server with accounts. Its owner can look for SASL and account-tag.", "servers");

/**
 * Reads the names of abilities, and adds them to a set.
 *
 * @param capabilitiesText The abilities with spaces between them, some with values.
 * @param capabilities The set.
 * @returns Nothing.
 */
export function addCapabilities(capabilitiesText: string, capabilities: Set<string>): void {

  // Only the names matter.
  capabilitiesText.split(" ").forEach((capabilityText) => capabilities.add(readElement(capabilityText.split(CAPABILITY_VALUE_SEPARATOR), FIRST_POSITION)));
}

/**
 * Tells whether a server has every ability that Chatten needs.
 *
 * @param capabilities What the server can do.
 * @returns True when nothing is missing.
 */
export function hasRequiredCapabilities(capabilities: ReadonlySet<string>): boolean {

  // Every single one is needed.
  return REQUIRED_CAPABILITIES.every((capability) => capabilities.has(capability));
}

/**
 * Lists what a sign-on asks for.
 *
 * @param extraCapabilities What is needed in addition.
 * @returns The names.
 */
export function listWantedCapabilities(extraCapabilities: readonly string[]): readonly string[] {

  // The required ones come first.
  return [...REQUIRED_CAPABILITIES, ...extraCapabilities];
}
