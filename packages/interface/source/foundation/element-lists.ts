/**
 * Does one simple thing with several elements or timers.
 */

// The first element of a list may not exist.
import { findFirst, type Optional } from "@incordex/primitives";

/**
 * Finds the first element of a list.
 *
 * @param elements The elements.
 * @returns The element, or an absent value.
 */
export function takeFirst<Item>(elements: Iterable<Item>): Optional<Item> {

  // Every element fits.
  return findFirst(Array.from(elements), () => true);
}

/**
 * Gives the keyboard to the first element.
 *
 * @param elements The elements.
 * @returns Nothing.
 */
export function focusFirst(elements: Iterable<HTMLElement>): void {

  // Look for it.
  const element = takeFirst(elements);

  // An empty list changes nothing.
  if (element.isPresent) {

    // The page must not jump.
    element.value.focus({ preventScroll: true });
  }
}

/**
 * Clicks on the first element.
 *
 * @param elements The elements.
 * @returns Nothing.
 */
export function clickFirst(elements: Iterable<HTMLElement>): void {

  // Look for it.
  const element = takeFirst(elements);

  // An empty list changes nothing.
  if (element.isPresent) {

    // This has the same effect as the mouse.
    element.value.click();
  }
}

/**
 * Removes elements from the page.
 *
 * @param elements The elements.
 * @returns Nothing.
 */
export function removeElements(elements: Iterable<Element>): void {

  // Copy the list first, because it can change while elements go.
  Array.from(elements).forEach((element) => element.remove());
}

/**
 * Stops timers and forgets them.
 *
 * @param timers The timers.
 * @returns Nothing.
 */
export function clearTimers(timers: Set<number>): void {

  // A timer that has rung does not mind.
  timers.forEach((timer) => {

    // Stop it.
    clearTimeout(timer);

    // Forget it.
    timers.delete(timer);
  });
}
