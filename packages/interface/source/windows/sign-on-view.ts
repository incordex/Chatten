/**
 * The first thing that everybody sees: the sign-on window.
 */

// The controls and the drawings.
import { translate } from "../foundation/language.ts";
import type { DeskSnapshot } from "@chatten/desk-protocol";
import { createBanner, createLabelledField, createPictureButton } from "../components/controls.ts";
import { HELP_DRAWING, KEY_DRAWING, SETUP_DRAWING, SIGN_ON_DRAWING } from "../components/drawings.ts";
import { createProblemBox } from "../components/problem-box.ts";
import { createButton, createDrawing, createElement } from "../foundation/elements.ts";
import { stayingOn } from "../foundation/preferences.ts";
import type { WindowContext } from "../foundation/window-context.ts";

/** Where the browser keeps the last screen name. */
const LAST_NAME_KEY = "chatten/last-screen-name";

/** Nobody has signed on yet. */
const NOBODY = "";

/** The version below the buttons. */
const VERSION_TEXT = "Version: 0.1.0 Kitten";

/** What the help says. */
const HELP_TEXT =
  "Your screen name lives on an IRC server, which checks your password. Your chats live on Incordex, sealed so that only you and your buddy can read them. New here? Click \"Get a Screen Name\".";

/**
 * Offers a screen name again next time.
 *
 * @param screenName The name.
 * @returns Nothing.
 */
export function rememberScreenName(screenName: string): void {

  // The browser keeps it.
  localStorage.setItem(LAST_NAME_KEY, screenName);
}

/**
 * Reads the screen name from the last time.
 *
 * @returns The name, or an empty text at the first start.
 */
export function readLastScreenName(): string {

  // The browser keeps it.
  return localStorage.getItem(LAST_NAME_KEY) ?? NOBODY;
}

/** What the sign-on window needs. */
export interface SignOnOptions {

  /** The password that was typed before a problem with the connection. */
  readonly password: string;

  /** Signs on, and keeps the password when the person wants to stay signed on. */
  readonly signOn: (screenName: string, password: string, isStaying: boolean) => void;

  /** Shows the form for a new name. */
  readonly showRegistration: () => void;

  /** Shows a message box. */
  readonly showMessage: (text: string) => void;
}

/**
 * Draws the sign-on window.
 *
 * @param context The window.
 * @param snapshot The state.
 * @param options What the window needs.
 * @returns The content of the window.
 */
export function createSignOnView(context: WindowContext, snapshot: DeskSnapshot, options: SignOnOptions): readonly Node[] {

  // Offer the name from the last time.
  const nameField = createLabelledField({ identifier: "screen-name", label: translate("Screen Name"), type: "text", value: snapshot.self.screenName || readLastScreenName() });

  // A server that does not answer is no reason to type the password again.
  const passwordField = createLabelledField({ identifier: "password", label: translate("Password"), type: "password", value: options.password });

  // The safe store of the system can keep the password.
  const stayingBox = createElement("input", { className: "check-box", identifier: "staying-box", attributes: { type: "checkbox", name: "staying-box" } });

  // Keep the last choice.
  stayingBox.checked = stayingOn.read() === "on";

  // The preview has no such store.
  const stayingRow = createElement("label", { className: "check-row", identifier: "staying-row", attributes: { for: "staying-box" } }, [stayingBox, createElement("span", { text: translate("Stay signed on") })]);

  // Hide what cannot work.
  stayingRow.hidden = !context.canKeepPasswords;

  /**
   * Opens the settings.
   *
   * @returns Nothing.
   */
  function openSetup(): void {

    // The servers are on the last page.
    context.openWindow({ view: "setup", screenName: NOBODY });
  }

  /**
   * Hands the name and the password over.
   *
   * @returns Nothing.
   */
  function signOn(): void {

    // Offer the name again next time.
    rememberScreenName(nameField.input.value.trim());

    // Ask the doorman.
    options.signOn(nameField.input.value.trim(), passwordField.input.value, stayingBox.checked && context.canKeepPasswords);
  }

  // The form also reacts to the enter key.
  const form = createElement("form", { className: "sign-on-form", identifier: "sign-on-form" }, [
    createElement("div", { className: "sign-on-heading" }, [createDrawing(KEY_DRAWING, "key-picture"), nameField.element]),
    createButton({ className: "link-button", identifier: "registration-link", text: translate("Get a Screen Name") }, options.showRegistration),
    passwordField.element,
    stayingRow,
    createProblemBox(snapshot.problem, { tryAgain: signOn, openSetup }),
  ]);

  // The native form would load a new page.
  form.addEventListener("submit", (submitEvent) => {

    // Stay in this window.
    submitEvent.preventDefault();

    // Sign on instead.
    signOn();
  });

  // The enter key needs a button for sending.
  form.append(createElement("input", { className: "hidden-submit", attributes: { type: "submit", tabindex: "-1", "aria-hidden": "true" } }));

  // Combine everything.
  return [
    createBanner(),
    form,
    createElement("div", { className: "picture-row", identifier: "sign-on-buttons" }, [
      createPictureButton("help-button", translate("Help"), HELP_DRAWING, () => options.showMessage(translate(HELP_TEXT))),
      createPictureButton("setup-button", translate("Setup"), SETUP_DRAWING, openSetup),
      createPictureButton("sign-on-button", translate("Sign On"), SIGN_ON_DRAWING, signOn),
    ]),
    createElement("p", { className: "version", identifier: "version", text: translate(VERSION_TEXT) }),
  ];
}
