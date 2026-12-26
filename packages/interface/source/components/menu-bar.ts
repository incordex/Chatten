/**
 * The menu bar of a window.
 */

// The elements and the lists.
import { readElement } from "@incordex/primitives";
import { focusFirst } from "../foundation/element-lists.ts";
import { createElement } from "../foundation/elements.ts";
import { createMenuList, FOCUS_INSIDE, findFocusedPosition, focusFirstEntry, type MenuEntry } from "./menu-list.ts";

/** A menu. */
export interface Menu {

  /** The word in the menu bar. */
  readonly label: string;

  /** Creates the lines. This happens at every opening, so that check marks are right. */
  readonly createEntries: () => readonly MenuEntry[];
}

/** Moves to the next menu. */
const ONE_STEP = 1;

/** A key that does not move. */
const NO_STEP = 0;

/** The steps of the arrow keys. */
const KEY_STEPS: ReadonlyMap<string, number> = new Map([
  ["ArrowRight", ONE_STEP],
  ["ArrowLeft", -ONE_STEP],
]);

/**
 * Gives the keyboard back to the word of a menu.
 *
 * @param menuElement The menu.
 * @returns Nothing.
 */
function focusLabel(menuElement: HTMLElement): void {

  // Every menu has one word.
  focusFirst(menuElement.querySelectorAll("summary"));
}

/**
 * Creates one menu.
 *
 * @param menu The menu.
 * @returns The element.
 */
function createMenu(menu: Menu): HTMLDetailsElement {

  // The browser opens and closes details by itself, also with the keyboard. The shared name closes the other menus.
  const menuElement = createElement("details", { className: "menu", attributes: { "data-menu": menu.label, name: "menu-bar" } }, [
    createElement("summary", { className: "menu-label", text: menu.label }),
  ]);

  // The list appears together with the opening.
  const listPlace = createElement("div", { className: "menu-place" });

  // Put it below the word.
  menuElement.append(listPlace);

  // Draw the lines fresh each time.
  menuElement.addEventListener("toggle", () => {

    // A closed menu needs no lines.
    listPlace.replaceChildren(
      ...(menuElement.open
        ? [
            createMenuList(menu.createEntries(), () => {

              // The menu has done its work.
              menuElement.open = false;
            }),
          ]
        : []),
    );
  });

  // Keys open the list and close it.
  menuElement.addEventListener("keydown", (keyboardEvent) => {

    // The first arrow goes into the list.
    if (keyboardEvent.key === "ArrowDown" && !listPlace.matches(FOCUS_INSIDE)) {

      // The window must not scroll.
      keyboardEvent.preventDefault();

      // Show the lines.
      menuElement.open = true;

      // The lines appear a moment later.
      requestAnimationFrame(() => focusFirstEntry(listPlace));
    }

    // Escape closes only the menu, and not the window.
    if (keyboardEvent.key === "Escape" && menuElement.open) {

      // The window does not see this key.
      keyboardEvent.stopPropagation();

      // Close the menu.
      menuElement.open = false;

      // Stay in the menu bar.
      focusLabel(menuElement);
    }
  });

  // A click beside the menu closes it.
  document.addEventListener("pointerdown", (pointerEvent) => {

    // Clicks inside have their own meaning.
    if (!pointerEvent.composedPath().includes(menuElement)) {

      // Close the menu.
      menuElement.open = false;
    }
  });

  // Return the finished menu.
  return menuElement;
}

/**
 * Closes all menus.
 *
 * @param menuElements The menus.
 * @returns Nothing.
 */
function closeMenus(menuElements: readonly HTMLDetailsElement[]): void {

  // A closed menu stays closed.
  menuElements.forEach((menuElement) => {

    // Close it.
    menuElement.open = false;
  });
}

/**
 * Moves the keyboard to another menu.
 *
 * @param menuElements All menus.
 * @param keyboardEvent The key.
 * @returns Nothing.
 */
function moveInBar(menuElements: readonly HTMLDetailsElement[], keyboardEvent: KeyboardEvent): void {

  // Only two keys move.
  const step = KEY_STEPS.get(keyboardEvent.key) ?? NO_STEP;

  // Find the present menu.
  const position = findFocusedPosition(menuElements);

  // Leave all other keys to the window.
  if (step !== NO_STEP && position >= NO_STEP) {

    // Before the first menu comes the last one.
    const nextPosition = (position + step + menuElements.length) % menuElements.length;

    // Only one menu can be open.
    closeMenus(menuElements);

    // The person opens the next one with another key.
    focusLabel(readElement(menuElements, nextPosition));
  }
}

/**
 * Creates all menus.
 *
 * @param menus The menus.
 * @returns The elements.
 */
function createMenus(menus: readonly Menu[]): readonly HTMLDetailsElement[] {

  // Menus stay in their order.
  return menus.map(createMenu);
}

/**
 * Creates a menu bar.
 *
 * @param menus The menus in order.
 * @returns The element.
 */
export function createMenuBar(menus: readonly Menu[]): HTMLElement {

  // Create every menu.
  const menuElements = createMenus(menus);

  // A menu bar is a kind of navigation.
  const barElement = createElement("nav", { className: "menu-bar", identifier: "menu-bar" }, menuElements);

  // Arrow keys move between menus.
  barElement.addEventListener("keydown", (keyboardEvent) => moveInBar(menuElements, keyboardEvent));

  // Return the finished bar.
  return barElement;
}
