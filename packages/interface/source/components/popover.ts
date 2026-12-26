/**
 * A small box beside a button. Only one can be open, and a click beside it or the escape key closes it.
 */

// The box is an ordinary element.
import { focusFirst, removeElements } from "../foundation/element-lists.ts";
import { createElement } from "../foundation/elements.ts";

/** The class of the box. */
const POPOVER_CLASS = "popover";

/** Finds what the keyboard can use first. */
const CONTROL_SELECTOR = "input, button";

/** The distance to the edge of the window and to the button, in pixels. */
const EDGE_DISTANCE = 5;

/** The unit of positions. */
const PIXELS = "px";

/**
 * Closes the box.
 *
 * @returns Nothing.
 */
export function closePopover(): void {

  // There is at most one.
  removeElements(document.querySelectorAll(`.${POPOVER_CLASS}`));
}

/**
 * Opens a box beside an element.
 *
 * @param anchor The element.
 * @param label What the box is, for screen readers.
 * @param content The elements inside of it.
 * @returns Nothing.
 */
export function openPopover(anchor: Element, label: string, content: readonly Node[]): void {

  // Close the box before.
  closePopover();

  // Create the new one.
  const popover = createElement("div", { className: POPOVER_CLASS, attributes: { role: "dialog", "aria-label": label } }, content);

  // Show it, so that its size is known.
  document.body.append(popover);

  // Measure the button.
  const { left, top, bottom } = anchor.getBoundingClientRect();

  // Stay inside of the window.
  popover.style.left = `${Math.max(EDGE_DISTANCE, Math.min(left, innerWidth - popover.offsetWidth - EDGE_DISTANCE))}${PIXELS}`;

  // Prefer the place above the button.
  const placeAbove = top - popover.offsetHeight - EDGE_DISTANCE;

  // Use the place below when there is no room above.
  popover.style.top = `${Math.max(EDGE_DISTANCE, placeAbove >= EDGE_DISTANCE ? placeAbove : Math.min(bottom + EDGE_DISTANCE, innerHeight - popover.offsetHeight - EDGE_DISTANCE))}${PIXELS}`;

  // Escape closes only the box.
  popover.addEventListener("keydown", (keyboardEvent) => {

    // Other keys belong to the controls.
    if (keyboardEvent.key === "Escape") {

      // The window does not see this key.
      keyboardEvent.stopPropagation();

      // Close the box.
      closePopover();

      // Go back to the button.
      focusFirst(anchor instanceof HTMLElement ? [anchor] : []);
    }
  });

  // The keyboard works at once.
  focusFirst(popover.querySelectorAll<HTMLElement>(CONTROL_SELECTOR));
}

/**
 * Prepares a window for such boxes.
 *
 * @returns Nothing.
 */
export function preparePopovers(): void {

  // A click beside the box closes it.
  document.addEventListener("pointerdown", (pointerEvent) => {

    // Clicks inside have their own meaning.
    if (!(pointerEvent.target instanceof Element && pointerEvent.target.matches(`.${POPOVER_CLASS} *, .${POPOVER_CLASS}`))) {

      // Close the box.
      closePopover();
    }
  });
}
