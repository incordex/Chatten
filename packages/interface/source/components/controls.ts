/**
 * Controls that several windows share.
 */

// The elements and the drawings.
import { createButton, createDrawing, createElement } from "../foundation/elements.ts";
import { translate } from "../foundation/language.ts";
import { KITTEN_DRAWING, NAME_DRAWING } from "./drawings.ts";

/** How long a button says that it has worked. */
const MOMENT_IN_MILLISECONDS = 1_600;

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
  return createElement("div", { className: "banner", identifier: "banner", attributes: { role: "img", "aria-label": translate("Chatten") } }, [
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
 * Creates a button that copies an address.
 *
 * @param addressElement The address.
 * @param showProblem Tells the person when the system does not allow it.
 * @returns The button.
 */
export function createCopyButton(addressElement: HTMLOutputElement, showProblem: (text: string) => void): HTMLButtonElement {

  // The word changes for a moment after the click.
  const label = translate("Copy Address");

  // Not every system allows windows to copy by themselves.
  const copyButton = createTextButton("copy-button", label, () => {

    // The address is also selectable by hand.
    navigator.clipboard
      .writeText(addressElement.value)
      .then(() => showForMoment(copyButton, translate("Copied"), label))
      .catch(() => showProblem(translate("The address could not be copied. Please select it and copy it yourself.")));
  });

  // Return the finished button.
  return copyButton;
}

/**
 * Shows another word on a button for a moment.
 *
 * @param button The button.
 * @param momentaryLabel The word for the moment.
 * @param label The word afterwards.
 * @returns Nothing.
 */
function showForMoment(button: HTMLButtonElement, momentaryLabel: string, label: string): void {

  // The person sees that it worked.
  button.textContent = momentaryLabel;

  // The next address can be copied again.
  setTimeout(() => {

    // Go back.
    button.textContent = label;
  }, MOMENT_IN_MILLISECONDS);
}
