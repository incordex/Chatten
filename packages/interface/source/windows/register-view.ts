/**
 * The form for a new screen name.
 */

// The controls and the rules for names.
import type { DeskSnapshot } from "@chatten/desk-protocol";
import { isScreenName } from "@chatten/foundation";
import { createBanner, createButtonRow, createLabelledField, createParagraph, createTextButton } from "../components/controls.ts";
import { createElement } from "../foundation/elements.ts";
import { translate } from "../foundation/language.ts";
import { rememberScreenName } from "./sign-on-view.ts";

/** Shorter passwords are guessed too easily. */
const SHORTEST_PASSWORD = 8;

/** Most IRC servers accept no spaces in a password. */
const SPACE_PATTERN = /\s/u;

/** Nothing was typed, or nothing is wrong. */
const NO_TEXT = "";

/** What the person has typed. */
export interface NewAccount {

  /** The screen name. */
  readonly screenName: string;

  /** The password. */
  readonly password: string;

  /** The password once more. */
  readonly repeatedPassword: string;
}

/** Nothing was typed yet. */
export const NO_ACCOUNT: NewAccount = { screenName: NO_TEXT, password: NO_TEXT, repeatedPassword: NO_TEXT };

/** What the window for a new name needs. */
export interface RegisterOptions {

  /** What was typed before a problem. */
  readonly typedAccount: NewAccount;

  /** Asks the server for the name. */
  readonly register: (account: NewAccount) => void;

  /** Shows the page before. */
  readonly goBack: () => void;

  /** Whether this is a step of the first start. */
  readonly isGuided: boolean;
}

/**
 * Finds out what is wrong with a new account.
 *
 * @param account What the person has typed.
 * @returns The problem, or an empty text.
 */
export function findAccountProblem(account: NewAccount): string {

  // The server accepts only certain names.
  if (!isScreenName(account.screenName)) {

    // Explain the rule.
    return translate("A name has 2 to 16 letters, digits, dashes or underscores, and starts with a letter.");
  }

  // The password also protects the key on this computer.
  if (account.password.length < SHORTEST_PASSWORD || SPACE_PATTERN.test(account.password)) {

    // Explain the rule.
    return translate("Please choose a password with at least 8 characters and without spaces.");
  }

  // A typing error would lock the person out.
  return account.password === account.repeatedPassword ? NO_TEXT : translate("The two passwords are different.");
}

/**
 * Draws the form for a new screen name.
 *
 * @param snapshot The state.
 * @param options What the window needs.
 * @returns The content of the window.
 */
export function createRegisterView(snapshot: DeskSnapshot, options: RegisterOptions): readonly Node[] {

  // The name stays after a mistake.
  const nameField = createLabelledField({ identifier: "new-name", label: translate("Screen Name"), type: "text", value: options.typedAccount.screenName });

  // The password.
  const passwordField = createLabelledField({ identifier: "new-password", label: translate("Password"), type: "password", value: options.typedAccount.password });

  // The password once more.
  const repeatField = createLabelledField({ identifier: "repeated-password", label: translate("Password once more"), type: "password", value: options.typedAccount.repeatedPassword });

  // Problems of the server and of the form appear in the same place.
  const problemElement = createElement("p", { className: "problem", identifier: "problem", text: translate(snapshot.problem.text, snapshot.problem.values), attributes: { role: "alert" } });

  // People can look at what they type.
  const visibilityBox = createElement("input", { className: "check-box", identifier: "show-password", attributes: { type: "checkbox", name: "show-password" } });

  // Show both or none.
  visibilityBox.addEventListener("change", () => {

    // The same field can hide its text or show it.
    [passwordField, repeatField].forEach((field) => field.input.setAttribute("type", visibilityBox.checked ? "text" : "password"));
  });

  /**
   * Asks the server for the name, when everything is right.
   *
   * @returns Nothing.
   */
  function register(): void {

    // Read the form.
    const account = { screenName: nameField.input.value.trim(), password: passwordField.input.value, repeatedPassword: repeatField.input.value };

    // Check it.
    const problem = findAccountProblem(account);

    // Show the problem, or remove the old one.
    problemElement.textContent = problem;

    // The server checks whether the name is free.
    if (problem === NO_TEXT) {

      // Offer the name next time.
      rememberScreenName(account.screenName);

      // Ask the doorman.
      options.register(account);
    }
  }

  // The form also reacts to the enter key.
  const form = createElement("form", { className: "register-form", identifier: "register-form" }, [
    createParagraph(translate("Choose a name for your buddies and a password. The server tells you at once whether the name is free.")),
    nameField.element,
    passwordField.element,
    repeatField.element,
    createElement("label", { className: "check-row", attributes: { for: "show-password" } }, [visibilityBox, createElement("span", { text: translate("Show the password") })]),
    problemElement,
    createElement("input", { className: "hidden-submit", attributes: { type: "submit", tabindex: "-1", "aria-hidden": "true" } }),
  ]);

  // The desk talks to the server, not the browser.
  form.addEventListener("submit", (submitEvent) => {

    // Stay on this page.
    submitEvent.preventDefault();

    // Go on.
    register();
  });

  // Start to type at once.
  requestAnimationFrame(() => (nameField.input.value === NO_TEXT ? nameField : passwordField).input.focus());

  // Put everything together.
  return [createBanner(), ...(options.isGuided ? [createElement("p", { className: "step-line", text: translate("Step 2 of 2: your name") })] : []), form, createButtonRow([createTextButton("register-button", translate("Get This Name"), register), createTextButton("back-button", translate("Back"), options.goBack)])];
}
