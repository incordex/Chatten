/**
 * Problems that people have to read. The text stays apart from its values, so that windows can translate it.
 */

/** What helps against a problem: nothing special, trying again, or other servers. */
export type ProblemHelp = "none" | "retry" | "servers";

/** A problem for people. */
export interface Problem {

  /** The text in English, with names in braces. It is empty when nothing is wrong. */
  readonly text: string;

  /** The words that replace the names in braces. */
  readonly values: Readonly<Record<string, string>>;

  /** What helps. */
  readonly help: ProblemHelp;
}

/** Everything is fine. */
export const NO_PROBLEM: Problem = { text: "", values: {}, help: "none" };

/**
 * Creates a problem.
 *
 * @param text The text in English, with names in braces.
 * @param help What helps.
 * @param values The words that replace the names.
 * @returns The problem.
 */
export function createProblem(text: string, help: ProblemHelp = "none", values: Readonly<Record<string, string>> = {}): Problem {

  // Put the parts together.
  return { text, values, help };
}
