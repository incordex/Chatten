/**
 * The list of a menu. The menu bar and the menus under the right mouse button share it.
 */

// The elements.
import { focusFirst } from "../foundation/element-lists.ts";
import { createButton, createElement } from "../foundation/elements.ts";

/** One line of a menu. */
export interface MenuEntry {

  /** What the line says. */
  readonly label: string;

  /** Whether a check mark stands in front of the line. */
  readonly isChecked: boolean;

  /** Whether a thin line separates it from the line before. */
  readonly hasLineAbove: boolean;

  /** What happens after a click. */
  readonly handleClick: () => void;
}

/** Finds the element with the keyboard, and everything around it. */
export const FOCUS_INSIDE = ":focus-within";

/** Moves to the next line. */
const ONE_STEP = 1;

/** The steps of the arrow keys. */
const KEY_STEPS: ReadonlyMap<string, number> = new Map([
  ["ArrowDown", ONE_STEP],
  ["ArrowUp", -ONE_STEP],
]);

/** A key that does not move. */
const NO_STEP = 0;

/**
 * Creates an ordinary line of a menu.
 *
 * @param label What the line says.
 * @param handleClick What happens after a click.
 * @returns The line.
 */
export function createEntry(label: string, handleClick: () => void): MenuEntry {

  // Most lines need nothing else.
  return { label, isChecked: false, hasLineAbove: false, handleClick };
}

/**
 * Creates a line that can have a check mark.
 *
 * @param label What the line says.
 * @param isChecked Whether the check mark is there.
 * @param handleClick What happens after a click.
 * @returns The line.
 */
export function createCheckEntry(label: string, isChecked: boolean, handleClick: () => void): MenuEntry {

  // The mark shows the present state.
  return { label, isChecked, hasLineAbove: false, handleClick };
}

/**
 * Separates a line from the line before.
 *
 * @param entry The line.
 * @returns The same line with a thin line above.
 */
export function separateEntry(entry: MenuEntry): MenuEntry {

  // Nothing else changes.
  return { ...entry, hasLineAbove: true };
}

/**
 * Lists the buttons of a menu.
 *
 * @param listElement The list.
 * @returns The buttons in order.
 */
function listButtons(listElement: HTMLElement): readonly HTMLButtonElement[] {

  // Every line is a button.
  return Array.from(listElement.querySelectorAll("button"));
}

/**
 * Gives the keyboard to the first line of a menu.
 *
 * @param listElement The list.
 * @returns Nothing.
 */
export function focusFirstEntry(listElement: HTMLElement): void {

  // An empty menu has no first line.
  focusFirst(listButtons(listElement));
}

/**
 * Finds the element that has the keyboard.
 *
 * @param elements The elements.
 * @returns Its position, or a negative number.
 */
export function findFocusedPosition(elements: readonly Element[]): number {

  // The keyboard can also be on something inside of an element.
  return elements.findIndex((element) => element.matches(FOCUS_INSIDE));
}

/**
 * Moves the keyboard up or down inside of a menu.
 *
 * @param listElement The list.
 * @param keyboardEvent The key.
 * @returns Nothing.
 */
function moveInList(listElement: HTMLElement, keyboardEvent: KeyboardEvent): void {

  // Only two keys move.
  const step = KEY_STEPS.get(keyboardEvent.key) ?? NO_STEP;

  // Leave all other keys to the window.
  if (step !== NO_STEP) {

    // The window must not scroll.
    keyboardEvent.preventDefault();

    // Find the present line.
    const buttons = listButtons(listElement);

    // Before the first line comes the last one.
    const nextPosition = (findFocusedPosition(buttons) + step + buttons.length) % buttons.length;

    // Move there.
    focusFirst(buttons.slice(nextPosition));
  }
}

/**
 * Creates the button of a line.
 *
 * @param entry The line.
 * @param closeMenu Closes the menu.
 * @returns The button.
 */
function createEntryButton(entry: MenuEntry, closeMenu: () => void): HTMLElement {

  // Name every class that fits.
  const className = ["menu-entry", ...(entry.hasLineAbove ? ["menu-entry-separated"] : [])].join(" ");

  // Screen readers know lines with and without a mark.
  return createButton(
    { className, text: entry.label, attributes: { "data-entry": entry.label, role: entry.isChecked ? "menuitemcheckbox" : "menuitem", ...(entry.isChecked ? { "aria-checked": "true" } : {}) } },
    () => {

      // The menu has done its work.
      closeMenu();

      // Do what the person asked for.
      entry.handleClick();
    },
  );
}

/**
 * Creates the buttons of all lines.
 *
 * @param entries The lines.
 * @param closeMenu Closes the menu.
 * @returns The buttons.
 */
function createEntryButtons(entries: readonly MenuEntry[], closeMenu: () => void): readonly HTMLElement[] {

  // Lines stay in their order.
  return entries.map((entry) => createEntryButton(entry, closeMenu));
}

/**
 * Creates the list of a menu.
 *
 * @param entries The lines.
 * @param closeMenu Closes the menu.
 * @returns The list.
 */
export function createMenuList(entries: readonly MenuEntry[], closeMenu: () => void): HTMLElement {

  // Lines stay in their order.
  const listElement = createElement("div", { className: "menu-list", attributes: { role: "menu" } }, createEntryButtons(entries, closeMenu));

  // Arrow keys move between lines.
  listElement.addEventListener("keydown", (keyboardEvent) => moveInList(listElement, keyboardEvent));

  // Return the finished list.
  return listElement;
}
