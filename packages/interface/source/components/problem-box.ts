/**
 * Shows a problem in plain words, together with what helps.
 */

// The problem and the elements.
import type { Problem } from "@chatten/foundation";
import { createButton, createElement } from "../foundation/elements.ts";
import { translate } from "../foundation/language.ts";

/** The name of the value with words for people who run servers. */
const DETAILS_NAME = "details";

/** Nothing to say. */
const NO_TEXT = "";

/** What can help. */
export interface ProblemActions {

  /** Does the same again. */
  readonly tryAgain: () => void;

  /** Shows where the servers are. */
  readonly openSetup: () => void;
}

/**
 * Creates the buttons that help.
 *
 * @param problem The problem.
 * @param actions What can help.
 * @returns The buttons. The list is empty when only the person can help.
 */
function createHelpButtons(problem: Problem, actions: ProblemActions): readonly HTMLElement[] {

  // The servers can be the reason in both cases.
  const setupButton = createButton({ className: "link-button", identifier: "problem-setup", text: translate("Open Setup") }, actions.openSetup);

  // Each kind of help has its own buttons.
  switch (problem.help) {
    case "none":
      return [];
    case "servers":
      return [setupButton];
    case "retry":
      return [createButton({ className: "link-button", identifier: "problem-retry", text: translate("Try Again") }, actions.tryAgain), setupButton];
  }
}

/**
 * Creates the details that most people do not need.
 *
 * @param problem The problem.
 * @returns The details in a list, or an empty list.
 */
function createDetails(problem: Problem): readonly HTMLElement[] {

  // Most problems have none.
  const details = problem.values[DETAILS_NAME] ?? NO_TEXT;

  // One click shows them.
  return details === NO_TEXT ? [] : [createElement("details", { className: "problem-details" }, [createElement("summary", { text: translate("Details") }), createElement("p", { className: "paragraph", text: details })])];
}

/**
 * Shows a problem.
 *
 * @param problem The problem.
 * @param actions What can help.
 * @returns The box. It is invisible when nothing is wrong.
 */
export function createProblemBox(problem: Problem, actions: ProblemActions): HTMLElement {

  // Screen readers say it at once.
  const box = createElement("div", { className: "problem-box", identifier: "problem-box", attributes: { role: "alert" } }, [
    createElement("p", { className: "problem", identifier: "problem", text: translate(problem.text, problem.values) }),
    createElement("div", { className: "problem-help" }, createHelpButtons(problem, actions)),
    ...createDetails(problem),
  ]);

  // Hide an empty box.
  box.hidden = problem.text === NO_TEXT;

  // Return the box.
  return box;
}
