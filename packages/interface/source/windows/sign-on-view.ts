/**
 * The first thing that everybody sees: the sign-on window.
 */

// The controls and the drawings.
import { translate } from "../foundation/language.ts";
import type { DeskSnapshot } from "@chatten/desk-protocol";
import { createBanner, createLabelledField, createPictureButton } from "../components/controls.ts";
import { HELP_DRAWING, KEY_DRAWING, SETUP_DRAWING, SIGN_ON_DRAWING } from "../components/drawings.ts";
import { createButton, createDrawing, createElement } from "../foundation/elements.ts";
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
 * Draws the sign-on window.
 *
 * @param context The window.
 * @param snapshot The state.
 * @param showRegistration Shows the form for a new name.
 * @param showMessage Shows a message box.
 * @returns The content of the window.
 */
export function createSignOnView(context: WindowContext, snapshot: DeskSnapshot, showRegistration: () => void, showMessage: (text: string) => void): readonly Node[] {

  // Offer the name from the last time.
  const nameField = createLabelledField({ identifier: "screen-name", label: translate("Screen Name"), type: "text", value: snapshot.self.screenName || (localStorage.getItem(LAST_NAME_KEY) ?? NOBODY) });

  // The password is never kept.
  const passwordField = createLabelledField({ identifier: "password", label: translate("Password"), type: "password", value: "" });

  /**
   * Sends the name and the password to the desk.
   *
   * @returns Nothing.
   */
  function signOn(): void {

    // Offer the name again next time.
    rememberScreenName(nameField.input.value.trim());

    // Ask the doorman.
    context.sendCommand({ kind: "sign-on", screenName: nameField.input.value.trim(), password: passwordField.input.value, isRegistration: false });
  }

  // The form also reacts to the enter key.
  const form = createElement("form", { className: "sign-on-form", identifier: "sign-on-form" }, [
    createElement("div", { className: "sign-on-heading" }, [createDrawing(KEY_DRAWING, "key-picture"), nameField.element]),
    createButton({ className: "link-button", identifier: "registration-link", text: translate("Get a Screen Name") }, showRegistration),
    passwordField.element,
    createElement("p", { className: "problem", identifier: "problem", text: translate(snapshot.problem), attributes: { role: "alert" } }),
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
      createPictureButton("help-button", translate("Help"), HELP_DRAWING, () => showMessage(translate(HELP_TEXT))),
      createPictureButton("setup-button", translate("Setup"), SETUP_DRAWING, () => context.openWindow({ view: "setup", screenName: "" })),
      createPictureButton("sign-on-button", translate("Sign On"), SIGN_ON_DRAWING, signOn),
    ]),
    createElement("p", { className: "version", identifier: "version", text: translate(VERSION_TEXT) }),
  ];
}
