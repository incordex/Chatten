/**
 * The menus under the right mouse button. The menu key of the keyboard opens them too.
 */

// The elements and the lists.
import { focusFirst, removeElements } from "../foundation/element-lists.ts";
import { createMenuList, focusFirstEntry, type MenuEntry } from "./menu-list.ts";

/** The class of the open menu. */
const MENU_CLASS = "context-menu";

/** Some space to the edge of the window. */
const EDGE_DISTANCE = 4;

/** The number of lines in an empty menu. */
const NO_ENTRIES = 0;

/** The unit of the style sheet. */
const PIXELS = "px";

/** Places where the menu of the system is better, because it can paste and correct words. */
const TEXT_FIELD_SELECTOR = "input, textarea";

/**
 * Closes the open menu.
 *
 * @returns Nothing.
 */
function closeContextMenu(): void {

  // There is at most one.
  removeElements(document.querySelectorAll(`.${MENU_CLASS}`));
}

/**
 * Opens a menu.
 *
 * @param entries The lines.
 * @param left The distance from the left.
 * @param top The distance from the top.
 * @returns Nothing.
 */
export function openContextMenu(entries: readonly MenuEntry[], left: number, top: number): void {

  // Only one menu can be open.
  closeContextMenu();

  // An empty menu would only confuse.
  if (entries.length === NO_ENTRIES) {

    // Leave.
    return;
  }

  // The element that gets the keyboard back.
  const earlierElements = Array.from(document.querySelectorAll<HTMLElement>(":focus"));

  // Draw the lines.
  const menuElement = createMenuList(entries, closeContextMenu);

  // This menu floats above everything.
  menuElement.classList.add(MENU_CLASS);

  // Show it, so that its size is known.
  document.body.append(menuElement);

  // Stay inside of the window.
  menuElement.style.left = `${Math.max(EDGE_DISTANCE, Math.min(left, innerWidth - menuElement.offsetWidth - EDGE_DISTANCE))}${PIXELS}`;

  // The same from the top.
  menuElement.style.top = `${Math.max(EDGE_DISTANCE, Math.min(top, innerHeight - menuElement.offsetHeight - EDGE_DISTANCE))}${PIXELS}`;

  // Escape closes only the menu.
  menuElement.addEventListener("keydown", (keyboardEvent) => {

    // Other keys move in the list.
    if (keyboardEvent.key === "Escape") {

      // The window does not see this key.
      keyboardEvent.stopPropagation();

      // Close the menu.
      closeContextMenu();

      // Go back to where the person was.
      focusFirst(earlierElements);
    }
  });

  // Arrow keys work at once.
  focusFirstEntry(menuElement);
}

/**
 * Gives an element its own menu.
 *
 * @param element The element.
 * @param createEntries Creates the lines at the moment of the click.
 * @returns Nothing.
 */
export function attachContextMenu(element: HTMLElement, createEntries: () => readonly MenuEntry[]): void {

  // The menu key sends the same event as the mouse.
  element.addEventListener("contextmenu", (mouseEvent) => {

    // The menu of the web view has nothing useful here.
    mouseEvent.preventDefault();

    // Elements around this one have menus too.
    mouseEvent.stopPropagation();

    // Open the menu under the mouse.
    openContextMenu(createEntries(), mouseEvent.clientX, mouseEvent.clientY);
  });
}

/**
 * Prepares a window for menus. Everything without a menu of its own shows none.
 *
 * @returns Nothing.
 */
export function prepareContextMenus(): void {

  // The menu of the web view can load pages again, which would only confuse people.
  document.addEventListener("contextmenu", (mouseEvent) => {

    // Text fields keep the menu of the system.
    if (!(mouseEvent.target instanceof Element && mouseEvent.target.closest(TEXT_FIELD_SELECTOR))) {

      // Show nothing.
      mouseEvent.preventDefault();
    }
  });

  // A click beside the menu closes it.
  document.addEventListener("pointerdown", (pointerEvent) => {

    // Clicks inside have their own meaning.
    if (!(pointerEvent.target instanceof Element && pointerEvent.target.closest(`.${MENU_CLASS}`))) {

      // Close the menu.
      closeContextMenu();
    }
  });

  // So does another window.
  addEventListener("blur", closeContextMenu);
}
