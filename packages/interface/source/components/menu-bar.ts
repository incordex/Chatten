/**
 * Menus with sunken and raised edges.
 */

// The elements of the menu.
import { createButton, createElement } from "../foundation/elements.ts";

/** One line of a menu. */
export interface MenuEntry {

  /** The text. */
  readonly label: string;

  /** What happens after a click. */
  readonly handleClick: () => void;
}

/** One menu. */
export interface Menu {

  /** The text in the bar. */
  readonly label: string;

  /** The lines. */
  readonly entries: readonly MenuEntry[];
}

/**
 * Creates the lines of a menu.
 *
 * @param menuElement The menu, which closes after a click.
 * @param entries The lines.
 * @returns The buttons.
 */
function createEntryButtons(menuElement: HTMLDetailsElement, entries: readonly MenuEntry[]): readonly HTMLElement[] {

  // Each line is a button.
  return entries.map((entry) =>
    createButton({ className: "menu-entry", text: entry.label, attributes: { "data-entry": entry.label } }, () => {

      // Close the menu first.
      menuElement.open = false;

      // Do the work.
      entry.handleClick();
    }),
  );
}

/**
 * Creates one menu.
 *
 * @param menu The menu.
 * @returns The element.
 */
function createMenu(menu: Menu): HTMLElement {

  // The native element opens and closes on its own, also with the keyboard.
  const menuElement = createElement("details", { className: "menu", attributes: { "data-menu": menu.label, name: "menu-bar" } }, [
    createElement("summary", { className: "menu-label", text: menu.label }),
  ]);

  // The list hangs below the label.
  menuElement.append(createElement("div", { className: "menu-list" }, createEntryButtons(menuElement, menu.entries)));

  // A click somewhere else closes the menu.
  document.addEventListener("pointerdown", (pointerEvent) => {

    // Clicks inside of the menu are handled there.
    if (!pointerEvent.composedPath().includes(menuElement)) {

      // Close it.
      menuElement.open = false;
    }
  });

  // Return the finished menu.
  return menuElement;
}

/**
 * Creates several menus.
 *
 * @param menus The menus.
 * @returns The elements.
 */
function createMenus(menus: readonly Menu[]): readonly HTMLElement[] {

  // Keep the order.
  return menus.map(createMenu);
}

/**
 * Creates a menu bar.
 *
 * @param menus The menus.
 * @returns The bar.
 */
export function createMenuBar(menus: readonly Menu[]): HTMLElement {

  // The bar is unique in its window.
  return createElement("nav", { className: "menu-bar", identifier: "menu-bar" }, createMenus(menus));
}
