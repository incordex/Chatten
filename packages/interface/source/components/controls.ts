/**
 * Controls that several windows share.
 */

// The elements and the drawings.
import { createButton, createDrawing, createElement } from "../foundation/elements.ts";
import { KITTEN_DRAWING, NAME_DRAWING } from "./drawings.ts";

/** What a text field has. */
export interface FieldOptions {

  /** The unique name of the field. */
  readonly identifier: string;

  /** The text above the field. */
  readonly label: string;

  /** The kind of field. */
  readonly type: "text" | "password" | "number";

  /** The text in the field. */
  readonly value: string;
}

/** A text field with its label. */
export interface LabelledField {

  /** The label together with the field. */
  readonly element: HTMLElement;

  /** The field. */
  readonly input: HTMLInputElement;
}

/**
 * Creates a button with a drawing above its text.
 *
 * @param identifier The unique name of the button.
 * @param label The text.
 * @param drawing The drawing.
 * @param handleClick What happens after a click.
 * @returns The button.
 */
export function createPictureButton(identifier: string, label: string, drawing: string, handleClick: () => void): HTMLButtonElement {

  // The text is below the drawing.
  return createButton({ className: "picture-button", identifier }, handleClick, [createDrawing(drawing, "button-picture"), createElement("span", { text: label })]);
}

/**
 * Creates an ordinary button.
 *
 * @param identifier The unique name of the button.
 * @param label The text.
 * @param handleClick What happens after a click.
 * @returns The button.
 */
export function createTextButton(identifier: string, label: string, handleClick: () => void): HTMLButtonElement {

  // The edges come from the style sheet.
  return createButton({ className: "text-button", identifier, text: label }, handleClick);
}

/**
 * Creates a text field with a label.
 *
 * @param options What the field has.
 * @returns The field.
 */
export function createLabelledField(options: FieldOptions): LabelledField {

  // Browsers must not correct names and passwords.
  const input = createElement("input", {
    className: "text-field",
    identifier: options.identifier,
    attributes: { name: options.identifier, type: options.type, spellcheck: "false", autocapitalize: "off", autocomplete: "off" },
  });

  // Set the start value.
  input.value = options.value;

  // The label also gives the field the keyboard.
  return { input, element: createElement("div", { className: "field-group" }, [createElement("label", { text: options.label, attributes: { for: options.identifier } }), input]) };
}

/**
 * Creates the banner with the mascot.
 *
 * @returns The banner.
 */
export function createBanner(): HTMLElement {

  // The drawings are one picture for people who cannot see them.
  return createElement("div", { className: "banner", identifier: "banner", attributes: { role: "img", "aria-label": "Chatten" } }, [
    createDrawing(KITTEN_DRAWING, "banner-kitten"),
    createDrawing(NAME_DRAWING, "banner-name"),
  ]);
}

/**
 * Creates a paragraph.
 *
 * @param text The text.
 * @returns The paragraph.
 */
export function createParagraph(text: string): HTMLElement {

  // The distance comes from the style sheet.
  return createElement("p", { className: "paragraph", text });
}

/**
 * Creates the row of buttons at the end of a dialog.
 *
 * @param buttons The buttons.
 * @returns The row.
 */
export function createButtonRow(buttons: readonly HTMLElement[]): HTMLElement {

  // The buttons stand on the right side.
  return createElement("div", { className: "button-row", identifier: "button-row" }, buttons);
}

/**
 * Creates the button that copies an address.
 *
 * @param addressElement The element with the address.
 * @param showMessage Shows a problem.
 * @returns The button.
 */
export function createCopyButton(addressElement: HTMLOutputElement, showMessage: (text: string) => void): HTMLButtonElement {

  // The address is read after the click.
  return createTextButton("copy-button", "Copy Address", () => {

    // The system can refuse.
    navigator.clipboard.writeText(addressElement.value).catch(() => showMessage("The address could not be copied. Please select it and copy it yourself."));
  });
}

/**
 * Does nothing after a message, which is what most messages need.
 *
 * @returns Nothing.
 */
function doNothing(): void {

  // The message said everything.
}

/**
 * Shows a message in the middle of the window.
 *
 * @param text The message.
 * @param handleClose Is called after the person has read the message.
 * @returns Nothing.
 */
export function showMessageBox(text: string, handleClose: () => void = doNothing): void {

  // The native dialog keeps the keyboard inside.
  const messageBox = createElement("dialog", { className: "message-box", identifier: "message-box" }, [createParagraph(text)]);

  // One button is enough.
  messageBox.append(createButtonRow([createTextButton("message-box-button", "OK", () => messageBox.close())]));

  // Clean up afterwards.
  messageBox.addEventListener("close", () => {

    // The message is read.
    messageBox.remove();

    // Go on with what was waiting for it.
    handleClose();
  });

  // Only the newest message matters.
  removeMessageBoxes();

  // Put the box into the window.
  document.body.append(messageBox);

  // Show it above everything else.
  messageBox.showModal();
}

/**
 * Removes earlier messages.
 *
 * @returns Nothing.
 */
function removeMessageBoxes(): void {

  // There is at most one.
  document.querySelectorAll("dialog.message-box").forEach((messageBox) => messageBox.remove());
}
