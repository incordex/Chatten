/**
 * The look of words: bold, italic, underlined and a color. The look of the next message is remembered.
 */

// The look is part of each message.
import { PLAIN_STYLE, TEXT_COLORS, type TextStyle } from "@chatten/messages";
import { createButton, createElement } from "../foundation/elements.ts";
import { translate } from "../foundation/language.ts";

/** Where the look of the next message is kept. */
const STYLE_KEY = "chatten-message-style";

/** The names of the colors in the order of the list. */
const COLOR_NAMES: readonly string[] = ["Standard", "Red", "Blue", "Green", "Purple", "Orange", "Teal", "Gray"];

/** A look that nobody has kept yet. */
const EMPTY_LOOK = "{}";

/**
 * Names a text color. The style sheet has a version of each color for both themes.
 *
 * @param colorIndex The position of the color in the list of colors.
 * @returns The color for a style.
 */
export function createColorReference(colorIndex: number): string {

  // The numbers in the style sheet are the same.
  return `var(--text-color-${colorIndex})`;
}

/**
 * Applies the look of a message to an element.
 *
 * @param element The element.
 * @param style The look.
 * @returns Nothing.
 */
export function applyTextStyle(element: HTMLElement, style: TextStyle): void {

  // Set the weight.
  element.style.fontWeight = style.isBold ? "bold" : "normal";

  // Set the slant.
  element.style.fontStyle = style.isItalic ? "italic" : "normal";

  // Set the line.
  element.style.textDecoration = style.isUnderlined ? "underline" : "none";

  // Set the color, which was checked when the message arrived.
  element.style.color = createColorReference(style.colorIndex);
}

/**
 * Reads the look of the last message.
 *
 * @returns The look.
 */
export function readKeptStyle(): TextStyle {

  // Only this program writes here.
  const keptStyle = JSON.parse(localStorage.getItem(STYLE_KEY) ?? EMPTY_LOOK) as Partial<TextStyle>;

  // Fill in what is missing.
  return { ...PLAIN_STYLE, ...keptStyle };
}

/**
 * Remembers a look for the next messages in all chats.
 *
 * @param style The look.
 * @returns Nothing.
 */
export function keepStyle(style: TextStyle): void {

  // It stays on this computer.
  localStorage.setItem(STYLE_KEY, JSON.stringify(style));
}

/**
 * Creates the fields with all colors.
 *
 * @param presentIndex The present color.
 * @param handleChoice What happens with the chosen color.
 * @returns The fields.
 */
export function createColorFields(presentIndex: number, handleChoice: (colorIndex: number) => void): HTMLElement {

  // Each color has a name for people who cannot tell it from the others.
  return createElement(
    "div",
    { className: "color-grid" },
    TEXT_COLORS.map((_color, position) => {

      // Read the name.
      const colorName = translate(COLOR_NAMES[position] ?? String(position));

      // Draw the field.
      return createButton({ className: "color-field", hint: colorName, attributes: { "data-color": String(position), "aria-label": colorName, "aria-pressed": String(position === presentIndex), style: `background:${createColorReference(position)}` } }, () => handleChoice(position));
    }),
  );
}
