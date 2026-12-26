/**
 * Shows a list that changes often, and touches only the lines that are different. Marked text, the focus and the
 * place in the list survive that way.
 */

// Lines can be missing.
import { ABSENT, lookUp } from "@incordex/primitives";
import { removeElements, takeFirst } from "./element-lists.ts";

/** One line of a list. */
export interface KeyedEntry {

  /** The name of the line, which no other line has. */
  readonly key: string;

  /** Everything that the line shows, as text. The line is drawn again when this changes. */
  readonly version: string;

  /** Draws the line. */
  readonly createLine: () => HTMLElement;

  /** Changes small things in place, such as a sign beside a text. */
  readonly refreshLine: (line: HTMLElement) => void;
}

/** A line that is visible. */
interface ShownLine {

  /** What the line shows. */
  readonly version: string;

  /** The element. */
  readonly element: HTMLElement;
}

/** Finds the element with the keyboard, and everything around it. */
const FOCUS_INSIDE = ":focus-within";

/** One line. */
const ONE_LINE = 1;

/**
 * Lists the elements of lines.
 *
 * @param lines The lines.
 * @returns The elements in order.
 */
function listElements(lines: ReadonlyMap<string, ShownLine>): readonly HTMLElement[] {

  // The map keeps the order.
  return Array.from(lines.values()).map((line) => line.element);
}

/**
 * Finds elements that do not belong to the list any more.
 *
 * @param container The element around all lines.
 * @param wantedElements The lines that stay.
 * @returns The others.
 */
function selectOldElements(container: HTMLElement, wantedElements: ReadonlySet<Element>): readonly Element[] {

  // Keep the order.
  return Array.from(container.children).filter((child) => !wantedElements.has(child));
}

/** A list of lines with names. */
export class KeyedList {

  /** The element around all lines. */
  private readonly container: HTMLElement;

  /** The visible lines by name. */
  private shownLines: ReadonlyMap<string, ShownLine> = new Map();

  /**
   * Prepares an empty list.
   *
   * @param container The element around all lines. Nothing else may be inside of it.
   */
  constructor(container: HTMLElement) {

    // Keep the element.
    this.container = container;
  }

  /**
   * Shows new lines.
   *
   * @param entries All lines in order.
   * @returns Nothing.
   */
  showEntries(entries: readonly KeyedEntry[]): void {

    // Remember where the keyboard is.
    const focusedKeys = this.findFocusedKeys();

    // Keep, change or draw each line.
    const nextLines = this.prepareLines(entries);

    // Read the elements in order.
    const nextElements = listElements(nextLines);

    // Remove what is gone, before the rest is put in order.
    removeElements(selectOldElements(this.container, new Set(nextElements)));

    // From now on, these lines are visible.
    this.shownLines = nextLines;

    // Put every line where it belongs.
    this.placeLines(nextElements);

    // A line that was drawn again gets the keyboard back.
    this.restoreFocus(focusedKeys);
  }

  /**
   * Keeps, changes or draws all lines.
   *
   * @param entries The lines.
   * @returns The visible lines by name.
   */
  private prepareLines(entries: readonly KeyedEntry[]): ReadonlyMap<string, ShownLine> {

    // The map keeps the order.
    return new Map(entries.map((entry) => [entry.key, this.prepareLine(entry)]));
  }

  /**
   * Keeps a line when nothing has changed, and draws it otherwise.
   *
   * @param entry The line.
   * @returns The visible line.
   */
  private prepareLine(entry: KeyedEntry): ShownLine {

    // Look for the line.
    const shownLine = lookUp(this.shownLines, entry.key);

    // Draw it only when that is necessary.
    const element = shownLine.isPresent && shownLine.value.version === entry.version ? shownLine.value.element : entry.createLine();

    // Small signs change without a new line.
    entry.refreshLine(element);

    // Return the line.
    return { version: entry.version, element };
  }

  /**
   * Puts all lines in their places.
   *
   * @param elements The lines in order.
   * @returns Nothing.
   */
  private placeLines(elements: readonly HTMLElement[]): void {

    // Start at the top.
    elements.forEach((element, position) => this.placeLine(element, position));
  }

  /**
   * Puts a line in its place.
   *
   * @param element The line.
   * @param position The place.
   * @returns Nothing.
   */
  private placeLine(element: HTMLElement, position: number): void {

    // Read what is there now.
    const presentElement = takeFirst(Array.from(this.container.children).slice(position, position + ONE_LINE));

    // Moving a line would lose its marked text, so move only when it is wrong.
    if (!presentElement.isPresent) {

      // The list ends here.
      this.container.append(element);
    } else if (presentElement.value !== element) {

      // Push the others down.
      presentElement.value.before(element);
    }
  }

  /**
   * Finds the line that has the keyboard.
   *
   * @returns Its name in a list, or an empty list.
   */
  private findFocusedKeys(): readonly string[] {

    // At most one line contains the focused element.
    return Array.from(this.shownLines.entries()).flatMap(([key, line]) => (line.element.matches(FOCUS_INSIDE) ? [key] : []));
  }

  /**
   * Gives the keyboard back to a line.
   *
   * @param focusedKeys The name of the line in a list, or an empty list.
   * @returns Nothing.
   */
  private restoreFocus(focusedKeys: readonly string[]): void {

    // Find the line again.
    const focusedKey = takeFirst(focusedKeys);

    // It can be gone.
    const line = focusedKey.isPresent ? lookUp(this.shownLines, focusedKey.value) : ABSENT;

    // Most of the time, the line has never lost the keyboard.
    if (line.isPresent && !line.value.element.matches(FOCUS_INSIDE)) {

      // The list must not jump.
      line.value.element.focus({ preventScroll: true });
    }
  }
}
