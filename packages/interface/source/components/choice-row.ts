/**
 * A row with a label and a few choices, of which one is pressed.
 */

// The elements and the words.
import { createButton, createElement } from "../foundation/elements.ts";
import { translate } from "../foundation/language.ts";

/** One choice of a setting. */
export interface Choice<Value extends string> {

  /** The value. */
  readonly value: Value;

  /** The word on the button. */
  readonly label: string;
}

/**
 * Creates a row with a few choices, of which one is pressed.
 *
 * @param identifier The name of the setting.
 * @param label What the setting is about.
 * @param choices The choices.
 * @param readValue Reads the present choice.
 * @param changeValue Changes it.
 * @returns The row.
 */
export function createChoiceRow<Value extends string>(identifier: string, label: string, choices: readonly Choice<Value>[], readValue: () => Value, changeValue: (value: Value) => void): HTMLElement {

  // The buttons belong together.
  const choiceElement = createElement("div", { className: "choice", attributes: { role: "group", "aria-label": label, "data-setting": identifier } });

  /**
   * Draws the button of one choice.
   *
   * @param choice The choice.
   * @returns The button.
   */
  function createChoiceButton(choice: Choice<Value>): HTMLElement {

    // The present choice is pressed.
    return createButton({ className: "choice-button", text: choice.label, attributes: { "data-choice": choice.value, "aria-pressed": String(readValue() === choice.value) } }, () => {

      // It counts at once.
      changeValue(choice.value);

      // Show it.
      markChoice();
    });
  }

  /**
   * Presses the button of the present choice.
   *
   * @returns Nothing.
   */
  function markChoice(): void {

    // The buttons stay, so that the keyboard keeps its place.
    choiceElement.querySelectorAll("button").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset["choice"] === readValue())));
  }

  /**
   * Draws the buttons of all choices.
   *
   * @returns Nothing.
   */
  function drawChoices(): void {

    // Choices stay in their order.
    choiceElement.append(...choices.map(createChoiceButton));
  }

  // Draw all choices.
  drawChoices();

  // The label stands on the left.
  return createElement("div", { className: "choice-row" }, [createElement("span", { text: label }), choiceElement]);
}

/**
 * Lists the two sides of a switch.
 *
 * @returns The choices.
 */
export function createSwitchChoices(): readonly Choice<"on" | "off">[] {

  // The words are the same everywhere.
  return [
    { value: "on", label: translate("On") },
    { value: "off", label: translate("Off") },
  ];
}
