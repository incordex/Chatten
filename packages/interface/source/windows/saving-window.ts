/**
 * The window that explains postage to somebody who has none, and shows what happens after the first coins arrive.
 */

// The controls and the state.
import type { ArchiveView, BuddyView, DeskSnapshot } from "@chatten/desk-protocol";
import { PLAIN_STYLE } from "@chatten/messages";
import { showMessageBox } from "../components/boxes.ts";
import { createButtonRow, createCopyButton, createParagraph, createTextButton } from "../components/controls.ts";
import { createWindowFrame } from "../components/window-frame.ts";
import { createElement } from "../foundation/elements.ts";
import { translate } from "../foundation/language.ts";
import type { OpenWindow, WindowContext } from "../foundation/window-context.ts";

/** Explains why saving costs something. */
const REASON_TEXT = "Your messages already reach your buddies without any coins. To keep a chat forever, every page needs a stamp, and whoever writes the page pays for it. A single coin lasts for a very long time.";

/** The message that asks a buddy. The person sees it in the chat. */
const REQUEST_TEXT = 'Could you lend me some postage, so that Chatten can save my messages? Open "People" above our chat, then "Send Postage...". One coin is plenty :-)';

/** Shown after everything has worked. */
const READY_TEXT = "Done! From now on, Chatten saves every chat by itself.";

/** Shown while the first coins are missing. */
const MINING_TEXT = 'Or earn coins with your own Incordex node. Start it with "--mine" and this address:';

/** The number of steps before the first one is done. */
const NOTHING = 0;

/** The coins are here. */
const COINS_ARRIVED = 1;

/** The cabinet is open. */
const CABINET_OPEN = 2;

/** Everything is saved. */
const EVERYTHING_SAVED = 3;

/**
 * Counts the finished steps.
 *
 * @param archive What is known about Incordex.
 * @returns The number of steps.
 */
function countFinishedSteps(archive: ArchiveView): number {

  // The desk works through the same steps.
  switch (archive.state) {
    case "building-cabinet":
      return COINS_ARRIVED;
    case "ready":
      return archive.waitingMessageCount > NOTHING ? CABINET_OPEN : EVERYTHING_SAVED;
    default:
      return NOTHING;
  }
}

/**
 * Names the steps.
 *
 * @param archive What is known about Incordex.
 * @returns The words in order.
 */
function describeSteps(archive: ArchiveView): readonly string[] {

  // A few coins can still be too few.
  const coinText = archive.state === "needs-postage" && archive.balanceText !== "0" ? translate("Get coins. You have {balance}, which is not enough.", { balance: archive.balanceText }) : translate("Get coins");

  // Name what is waiting.
  const messageText = archive.waitingMessageCount > NOTHING ? translate("Save your messages. {count} waiting.", { count: String(archive.waitingMessageCount) }) : translate("Save your messages");

  // The cabinet is needed only once.
  return [coinText, translate("Open your cabinet on Incordex"), messageText];
}

/**
 * Draws one step.
 *
 * @param step The words.
 * @param position The position of the step.
 * @param finishedSteps The number of finished steps.
 * @returns The line.
 */
function createStepLine(step: string, position: number, finishedSteps: number): HTMLElement {

  // The style sheet draws the marks.
  return createElement("li", {
    className: "saving-step",
    text: step,
    attributes: { "data-step": String(position), "data-is-finished": String(position < finishedSteps), "data-is-current": String(position === finishedSteps) },
  });
}

/**
 * Draws the steps.
 *
 * @param archive What is known about Incordex.
 * @returns The lines.
 */
function createStepLines(archive: ArchiveView): readonly HTMLElement[] {

  // Steps are finished from the top to the bottom.
  return describeSteps(archive).map((step, position) => createStepLine(step, position, countFinishedSteps(archive)));
}

/**
 * Selects the buddies who can be asked.
 *
 * @param snapshot The state.
 * @returns The buddies who get a message at once.
 */
function selectHelpers(snapshot: DeskSnapshot): readonly BuddyView[] {

  // Without a key, the message would have to wait.
  return snapshot.buddies.filter((buddy) => !buddy.isRoom && buddy.presence !== "offline" && buddy.hasKey && !buddy.hasNewKey);
}

/**
 * Tells whether a buddy can still be asked.
 *
 * @param helpers The buddies who can be asked.
 * @param screenName The chosen buddy.
 * @returns True when the buddy is among them.
 */
function isHelper(helpers: readonly BuddyView[], screenName: string): boolean {

  // Compare the names.
  return helpers.some((buddy) => buddy.screenName === screenName);
}

/**
 * Creates the entries of the list of buddies.
 *
 * @param helpers The buddies.
 * @returns The entries.
 */
function createHelperOptions(helpers: readonly BuddyView[]): readonly HTMLElement[] {

  // The name is also the value.
  return helpers.map((buddy) => createElement("option", { text: buddy.screenName, attributes: { value: buddy.screenName } }));
}

/**
 * Opens the window.
 *
 * @param context The window.
 * @returns The open window.
 */
export function openSavingWindow(context: WindowContext): OpenWindow {

  // Draw the frame.
  const frame = createWindowFrame(context, true);

  // Name the window.
  frame.changeTitle(translate("Save Your Chats"));

  // The explanation changes at the end.
  const reasonElement = createParagraph(translate(REASON_TEXT));

  // The steps change with every block.
  const stepList = createElement("ol", { className: "saving-steps", identifier: "saving-steps", attributes: { "aria-label": translate("What is left to do") } });

  // The buddies come and go.
  const helperSelect = createElement("select", { className: "text-field", identifier: "helper-choice", attributes: { name: "helper-choice", "aria-label": translate("Buddy") } });

  // Asks the chosen buddy.
  const askButton = createTextButton("ask-button", translate("Ask"), () => {

    // The request is an ordinary message.
    context.sendCommand({ kind: "send-message", screenName: helperSelect.value, text: translate(REQUEST_TEXT), style: PLAIN_STYLE, reference: "" });

    // Show the chat with the request.
    context.openWindow({ view: "conversation", screenName: helperSelect.value });
  });

  // Explains an empty list.
  const nobodyElement = createElement("p", { className: "small-text", identifier: "nobody-text", text: translate("None of your buddies is online right now.") });

  // The address stays the same.
  const addressElement = createElement("output", { className: "address", identifier: "wallet-address" });

  // Both ways to coins disappear together.
  const waysElement = createElement("div", { className: "saving-ways", identifier: "saving-ways" }, [
    createElement("section", { className: "group-box", identifier: "ask-group" }, [
      createElement("h2", { className: "group-title", text: translate("Ask a buddy") }),
      createElement("div", { className: "field-row", identifier: "ask-row" }, [helperSelect, askButton]),
      nobodyElement,
    ]),
    createElement("section", { className: "group-box", identifier: "mine-group" }, [
      createElement("h2", { className: "group-title", text: translate("Earn your own") }),
      createElement("p", { className: "small-text", text: translate(MINING_TEXT) }),
      addressElement,
    ]),
  ]);

  // The copy button is only useful together with the address.
  const copyButton = createCopyButton(addressElement, showMessageBox);

  // Put everything into the window.
  frame.replaceContent([reasonElement, stepList, waysElement, createButtonRow([copyButton, createTextButton("close-saving-button", translate("Close"), context.closeWindow)])]);

  /**
   * Shows who can be asked.
   *
   * @param helpers The buddies.
   * @returns Nothing.
   */
  function showHelpers(helpers: readonly BuddyView[]): void {

    // Keep the choice of the person.
    const chosenName = helperSelect.value;

    // Draw the list again.
    helperSelect.replaceChildren(...createHelperOptions(helpers));

    // The chosen buddy may have left.
    if (isHelper(helpers, chosenName)) {

      // Choose the same buddy again.
      helperSelect.value = chosenName;
    }

    // There may be nobody to choose.
    helperSelect.hidden = helpers.length === NOTHING;

    // Nobody can be asked then.
    askButton.hidden = helpers.length === NOTHING;

    // Explain the missing list.
    nobodyElement.hidden = helpers.length > NOTHING;
  }

  // Follow the state.
  return {
    handleEvent: (event) => {

      // Other events do not matter.
      if (event.kind !== "snapshot") {

        // Wait for the next one.
        return;
      }

      // Read what is known about Incordex.
      const { archive } = event.snapshot;

      // Coins are only needed until the cabinet opens.
      const isReady = archive.state === "ready";

      // Explain the reason, or the success.
      reasonElement.textContent = isReady ? translate(READY_TEXT) : translate(REASON_TEXT);

      // Show the steps.
      stepList.replaceChildren(...createStepLines(archive));

      // Show the address.
      addressElement.value = archive.walletAddress;

      // Hide what is not needed any more.
      waysElement.hidden = isReady;

      // The address is hidden too.
      copyButton.hidden = isReady;

      // Show who can be asked.
      showHelpers(selectHelpers(event.snapshot));
    },
  };
}
