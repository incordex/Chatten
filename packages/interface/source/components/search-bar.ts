/**
 * The bar that looks for words in a chat, or goes to a day.
 */

// The controls.
import { focusFirst } from "../foundation/element-lists.ts";
import { createButton, createElement } from "../foundation/elements.ts";
import { translate } from "../foundation/language.ts";

/** What the bar can ask for. */
export interface SearchActions {

  /** Looks for words, and returns the number of messages with them. */
  readonly search: (query: string) => number;

  /** Shows one of the found messages. */
  readonly showResult: (resultNumber: number) => void;

  /** Goes to the first message of a day or after it. */
  readonly goToDay: (moment: number) => void;
}

/** The bar. */
export interface SearchBar {

  /** The element. */
  readonly element: HTMLElement;

  /** Opens the bar. */
  readonly open: () => void;

  /** Looks again, because there are new messages. */
  readonly refresh: () => void;
}

/** No words. */
const NO_QUERY = "";

/** No result. */
const NOTHING = 0;

/** The step to the next result. */
const ONE_STEP = 1;

/** The start of a day on the clock of this computer. */
const DAY_START = "T00:00:00";

/**
 * Creates the bar.
 *
 * @param actions What the bar can ask for.
 * @returns The bar, which is closed at first.
 */
export function createSearchBar(actions: SearchActions): SearchBar {

  // The words.
  const queryField = createElement("input", { className: "text-field search-field", identifier: "chat-search", attributes: { name: "chat-search", type: "search", placeholder: translate("Search this chat"), "aria-label": translate("Search this chat"), autocomplete: "off" } });

  // The day.
  const dayField = createElement("input", { className: "text-field day-field", identifier: "chat-day", hint: translate("Go to a day"), attributes: { name: "chat-day", type: "date", "aria-label": translate("Go to a day") } });

  // The number of results.
  const countElement = createElement("span", { className: "search-count", identifier: "search-count", attributes: { role: "status" } });

  // Results are counted from the oldest message.
  const place = { resultCount: NOTHING, resultNumber: NOTHING };

  /**
   * Shows a result.
   *
   * @param resultNumber The number of the result. Numbers outside of the list start again on the other side.
   * @returns Nothing.
   */
  function showResult(resultNumber: number): void {

    // Go around.
    place.resultNumber = resultNumber > place.resultCount ? ONE_STEP : resultNumber < ONE_STEP ? place.resultCount : resultNumber;

    // Tell the number.
    countElement.textContent =
      queryField.value.trim() === NO_QUERY ? NO_QUERY : place.resultCount === NOTHING ? translate("Nothing found") : translate("{number} of {count}", { number: String(place.resultNumber), count: String(place.resultCount) });

    // Show the message.
    if (place.resultCount > NOTHING) {

      // The transcript marks it.
      actions.showResult(place.resultNumber - ONE_STEP);
    }
  }

  /**
   * Looks for the words.
   *
   * @returns Nothing.
   */
  function search(): void {

    // Count the results.
    place.resultCount = actions.search(queryField.value.trim());

    // The newest one is the most interesting.
    showResult(place.resultCount);
  }

  /**
   * Closes the bar.
   *
   * @returns Nothing.
   */
  function close(): void {

    // Forget the words.
    queryField.value = NO_QUERY;

    // Remove the marks.
    search();

    // Hide the bar.
    barElement.hidden = true;
  }

  // Everything stands in one row.
  const barElement = createElement("div", { className: "search-bar", identifier: "search-bar", attributes: { role: "search" } }, [
    queryField,
    countElement,
    createButton({ className: "format-button", identifier: "earlier-result", text: "▲", hint: translate("Earlier result") }, () => showResult(place.resultNumber - ONE_STEP)),
    createButton({ className: "format-button", identifier: "later-result", text: "▼", hint: translate("Later result") }, () => showResult(place.resultNumber + ONE_STEP)),
    dayField,
    createButton({ className: "format-button", identifier: "close-search", text: "✕", hint: translate("Close the search") }, close),
  ]);

  // The bar is closed at first.
  barElement.hidden = true;

  // Look while the person types.
  queryField.addEventListener("input", search);

  // Go to the day at once.
  dayField.addEventListener("change", () => {

    // The field can be emptied again.
    if (dayField.value !== NO_QUERY) {

      // Days start at midnight on this computer.
      actions.goToDay(new Date(`${dayField.value}${DAY_START}`).getTime());
    }
  });

  // The keyboard can do everything.
  barElement.addEventListener("keydown", (keyboardEvent) => {

    // Escape closes only the bar.
    if (keyboardEvent.key === "Escape") {

      // The window does not see this key.
      keyboardEvent.stopPropagation();

      // Close the bar.
      close();
    }

    // Enter goes on, and backwards with the shift key.
    if (keyboardEvent.key === "Enter" && keyboardEvent.target === queryField) {

      // The newest result came first, so the way leads into the past.
      showResult(place.resultNumber + (keyboardEvent.shiftKey ? ONE_STEP : -ONE_STEP));
    }
  });

  // The window can open the bar.
  return {
    element: barElement,
    open: () => {

      // Show the bar.
      barElement.hidden = false;

      // Start to type at once.
      focusFirst([queryField]);
    },
    refresh: () => {

      // The person may be looking at an older result.
      place.resultCount = barElement.hidden ? NOTHING : actions.search(queryField.value.trim());
    },
  };
}
