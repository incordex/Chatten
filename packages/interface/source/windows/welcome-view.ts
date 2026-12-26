/**
 * The first start: the servers, and then a name.
 */

// The controls and the servers.
import type { DeskSnapshot } from "@chatten/desk-protocol";
import { createBanner, createButtonRow, createParagraph, createTextButton } from "../components/controls.ts";
import { createServerForm, type ServerForm } from "../components/server-form.ts";
import { createButton, createElement } from "../foundation/elements.ts";
import { translate } from "../foundation/language.ts";
import type { WindowContext } from "../foundation/window-context.ts";

/** The first page. */
export interface WelcomeView {

  /** The content of the window. */
  readonly content: readonly Node[];

  /** The fields, which show whether the servers answer. */
  readonly form: ServerForm;
}

/** Where people go after the first page. */
export interface WelcomeActions {

  /** Shows the form for a new name. */
  readonly createName: () => void;

  /** Shows the sign-on. */
  readonly useName: () => void;
}

/**
 * Draws the first page that a new person sees.
 *
 * @param context The window.
 * @param snapshot The state.
 * @param actions Where people go next.
 * @returns The page.
 */
export function createWelcomeView(context: WindowContext, snapshot: DeskSnapshot, actions: WelcomeActions): WelcomeView {

  // The fields are the same as in Setup.
  const form = createServerForm(context, snapshot.settings);

  /**
   * Goes on when the servers make sense.
   *
   * @param goOn Shows the next page.
   * @returns Nothing.
   */
  function leave(goOn: () => void): void {

    // A server that does not answer yet is no reason to stop.
    if (form.save()) {

      // Show the next page.
      goOn();
    }
  }

  // Explain, ask and go on.
  return {
    form,
    content: [
      createBanner(),
      createElement("p", { className: "step-line", text: translate("Step 1 of 2: your servers") }),
      createElement("div", { className: "welcome-page", identifier: "welcome-page" }, [
        createParagraph(translate("Welcome! One server knows your name, and the other one keeps your chats, sealed so that nobody else can read them.")),
        ...form.content,
      ]),
      createButtonRow([form.testButton, createTextButton("welcome-next", translate("Next"), () => leave(actions.createName))]),
      createButton({ className: "link-button welcome-link", identifier: "welcome-skip", text: translate("I have a screen name already") }, () => leave(actions.useName)),
    ],
  };
}
