/**
 * What the main window shows while the person waits for the server, and when this computer has no key yet.
 */

// The controls.
import { translate } from "../foundation/language.ts";
import type { DeskSnapshot } from "@chatten/desk-protocol";
import { createBanner, createParagraph, createTextButton } from "../components/controls.ts";
import { createProblemBox } from "../components/problem-box.ts";
import { createElement } from "../foundation/elements.ts";
import type { WindowContext } from "../foundation/window-context.ts";

/** The steps of signing on. */
const PROGRESS_STEPS: readonly string[] = ["1. Knocking at the IRC server", "2. Checking your password", "3. Unlocking your key"];

/** Setup belongs to nobody. */
const NOBODY = "";

/** Explains a new computer. */
const NEW_COMPUTER_TEXT = "Your password is right, but this computer has no key for your chats yet.";

/** Explains a changed password. */
const LOCKED_KEY_TEXT = "Your password is right, but it does not open the key on this computer. Did you change it lately? Your recovery words open everything again.";

/**
 * Creates the lines of the progress.
 *
 * @returns The lines.
 */
function createStepLines(): readonly HTMLElement[] {

  // All steps are shown at once, because they take only a moment.
  return PROGRESS_STEPS.map((step, position) => createElement("li", { className: "progress-step", text: translate(step), attributes: { "data-step": String(position) } }));
}

/**
 * Draws the waiting window.
 *
 * @param context The window.
 * @param snapshot The state.
 * @returns The content of the window.
 */
export function createProgressView(context: WindowContext, snapshot: DeskSnapshot): readonly Node[] {

  // The kitten runs in the meantime.
  return [
    createBanner(),
    createElement("div", { className: "progress", identifier: "progress" }, [
      createElement("p", { className: "progress-name", text: snapshot.self.screenName }),
      createElement("div", { className: "progress-track", identifier: "progress-track" }, [createElement("span", { className: "progress-runner" })]),
      createElement("ol", { className: "progress-steps", identifier: "progress-steps" }, createStepLines()),
      createProblemBox(snapshot.problem, { tryAgain: () => context.sendCommand({ kind: "connect-now" }), openSetup: () => context.openWindow({ view: "setup", screenName: NOBODY }) }),
    ]),
    createElement("div", { className: "centered" }, [createTextButton("cancel-button", translate("Cancel"), () => context.sendCommand({ kind: "sign-off" }))]),
  ];
}

/**
 * Draws the choice between a new key and an existing one.
 *
 * @param context The window.
 * @param snapshot The state.
 * @returns The content of the window.
 */
export function createKeyChoiceView(context: WindowContext, snapshot: DeskSnapshot): readonly Node[] {

  // Words need more room than names.
  const wordsArea = createElement("textarea", {
    className: "text-area",
    identifier: "recovery-words",
    attributes: { name: "recovery-words", rows: "5", spellcheck: "false", placeholder: translate("Your 24 recovery words"), "aria-label": translate("Recovery words") },
  });

  // Combine both ways.
  return [
    createBanner(),
    createElement("div", { className: "key-choice", identifier: "key-choice" }, [
      createParagraph(snapshot.hasLockedKey ? translate(LOCKED_KEY_TEXT) : translate(NEW_COMPUTER_TEXT)),
      createElement("section", { className: "group-box", identifier: "restore-group" }, [
        createElement("h2", { className: "group-title", text: translate("I have used Chatten before") }),
        wordsArea,
        createElement("p", { className: "problem", identifier: "problem", text: translate(snapshot.problem.text, snapshot.problem.values), attributes: { role: "alert" } }),
        createTextButton("restore-button", translate("Bring back my chats"), () => context.sendCommand({ kind: "restore-key", recoveryWords: wordsArea.value })),
      ]),
      createElement("section", { className: "group-box", identifier: "create-group" }, [
        createElement("h2", { className: "group-title", text: translate("I am new here") }),
        createTextButton("create-key-button", translate("Make me a new key"), () => context.sendCommand({ kind: "create-key" })),
      ]),
    ]),
    createElement("div", { className: "centered" }, [createTextButton("cancel-button", translate("Cancel"), () => context.sendCommand({ kind: "sign-off" }))]),
  ];
}
