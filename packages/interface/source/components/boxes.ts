/**
 * Short words to the person: a box with one button, a question, and a line at the bottom of the window.
 */

// The elements.
import { removeElements } from "../foundation/element-lists.ts";
import { createElement } from "../foundation/elements.ts";
import { translate } from "../foundation/language.ts";
import { createButtonRow, createParagraph, createTextButton } from "./controls.ts";

/** How long a line stays at the bottom of the window. */
const TOAST_LIFETIME_IN_MILLISECONDS = 7_000;

/** Selects the boxes that are open. */
const BOX_SELECTOR = "dialog.message-box";

/** Selects the line at the bottom. */
const TOAST_SELECTOR = ".toast";

/** A line without a button. */
const NO_ACTION = "";

/**
 * Does nothing after a box.
 *
 * @returns Nothing.
 */
function doNothing(): void {

  // Most boxes only tell something.
}

/**
 * Removes the elements that a selector finds.
 *
 * @param selector The selector.
 * @returns Nothing.
 */
function removeAll(selector: string): void {

  // There is at most one of each.
  removeElements(document.querySelectorAll(selector));
}

/**
 * Opens a box in front of the window.
 *
 * @param content What the box contains.
 * @param handleClose What happens afterwards.
 * @returns The box.
 */
export function openBox(content: readonly Node[], handleClose: () => void = doNothing): HTMLDialogElement {

  // The browser keeps the keyboard inside of the box.
  const messageBox = createElement("dialog", { className: "message-box", identifier: "message-box" }, content);

  // Escape closes only the box, and not the window.
  messageBox.addEventListener("keydown", (keyboardEvent) => keyboardEvent.stopPropagation());

  // Clean up afterwards.
  messageBox.addEventListener("close", () => {

    // The box is not needed again.
    messageBox.remove();

    // Go on.
    handleClose();
  });

  // Only one box can be open.
  removeAll(BOX_SELECTOR);

  // Put it into the window.
  document.body.append(messageBox);

  // Everything behind it waits.
  messageBox.showModal();

  // The caller can close it.
  return messageBox;
}

/**
 * Tells something in a box.
 *
 * @param text The text.
 * @param handleClose What happens afterwards.
 * @returns Nothing.
 */
export function showMessageBox(text: string, handleClose: () => void = doNothing): void {

  // One button is enough.
  const messageBox = openBox([createParagraph(text), createButtonRow([createTextButton("message-box-button", translate("OK"), () => messageBox.close())])], handleClose);
}

/**
 * Asks before something happens that cannot be taken back.
 *
 * @param text The question.
 * @param answerLabel The word on the button that goes on.
 * @param handleAnswer What happens then.
 * @returns Nothing.
 */
export function askFirst(text: string, answerLabel: string, handleAnswer: () => void): void {

  // The safe button comes second and closes the box.
  const messageBox = openBox([
    createParagraph(text),
    createButtonRow([
      createTextButton("answer-button", answerLabel, () => {

        // The question is answered.
        messageBox.close();

        // Go on.
        handleAnswer();
      }),
      createTextButton("message-box-button", translate("Cancel"), () => messageBox.close()),
    ]),
  ]);
}

/**
 * Tells something at the bottom of the window. The line leaves by itself.
 *
 * @param text The text.
 * @param actionLabel The word on the button, or an empty text.
 * @param handleAction What the button does.
 * @returns Nothing.
 */
export function showToast(text: string, actionLabel: string = NO_ACTION, handleAction: () => void = doNothing): void {

  // Only the newest line counts.
  removeAll(TOAST_SELECTOR);

  // Screen readers read it aloud.
  const toastElement = createElement("div", { className: "toast", identifier: "toast", attributes: { role: "status" } }, [createElement("span", { className: "toast-text", text })]);

  // Many lines have a way back.
  if (actionLabel !== NO_ACTION) {

    // Offer it.
    toastElement.append(
      createTextButton("toast-button", actionLabel, () => {

        // The line is not needed any more.
        toastElement.remove();

        // Go back.
        handleAction();
      }),
    );
  }

  // Show the line.
  document.body.append(toastElement);

  // Remove it later. A line that is gone already does not mind.
  setTimeout(() => toastElement.remove(), TOAST_LIFETIME_IN_MILLISECONDS);
}
