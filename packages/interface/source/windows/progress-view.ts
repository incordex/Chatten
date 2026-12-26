/**
 * What the main window shows while the person waits for the server, and when this computer has no key yet.
 */

// The controls.
import type { DeskSnapshot } from "@chatten/desk-protocol";
import { createBanner, createParagraph, createTextButton } from "../components/controls.ts";
import { createElement } from "../foundation/elements.ts";
import type { WindowContext } from "../foundation/window-context.ts";

/** The steps of signing on. */
const PROGRESS_STEPS: readonly string[] = ["1. Knocking at the IRC server", "2. Checking your password", "3. Unlocking your key"];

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
  return PROGRESS_STEPS.map((step, position) => createElement("li", { className: "progress-step", text: step, attributes: { "data-step": String(position) } }));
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
    ]),
    createElement("div", { className: "centered" }, [createTextButton("cancel-button", "Cancel", () => context.sendCommand({ kind: "sign-off" }))]),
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
    attributes: { name: "recovery-words", rows: "5", spellcheck: "false", placeholder: "Your 24 recovery words", "aria-label": "Recovery words" },
  });

  // Combine both ways.
  return [
    createBanner(),
    createElement("div", { className: "key-choice", identifier: "key-choice" }, [
      createParagraph(snapshot.hasLockedKey ? LOCKED_KEY_TEXT : NEW_COMPUTER_TEXT),
      createElement("section", { className: "group-box", identifier: "restore-group" }, [
        createElement("h2", { className: "group-title", text: "I have used Chatten before" }),
        wordsArea,
        createElement("p", { className: "problem", identifier: "problem", text: snapshot.problem, attributes: { role: "alert" } }),
        createTextButton("restore-button", "Bring back my chats", () => context.sendCommand({ kind: "restore-key", recoveryWords: wordsArea.value })),
      ]),
      createElement("section", { className: "group-box", identifier: "create-group" }, [
        createElement("h2", { className: "group-title", text: "I am new here" }),
        createTextButton("create-key-button", "Make me a new key", () => context.sendCommand({ kind: "create-key" })),
      ]),
    ]),
    createElement("div", { className: "centered" }, [createTextButton("cancel-button", "Cancel", () => context.sendCommand({ kind: "sign-off" }))]),
  ];
}
