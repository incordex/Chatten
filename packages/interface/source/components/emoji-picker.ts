/**
 * All emoji in groups, with a search. The names come from the open list "emojibase".
 */

// The list, and the native elements.
import germanEmoji from "emojibase-data/de/compact.json";
import englishEmoji from "emojibase-data/en/compact.json";
import spanishEmoji from "emojibase-data/es/compact.json";
import frenchEmoji from "emojibase-data/fr/compact.json";
import { clearTimers } from "../foundation/element-lists.ts";
import { createButton, createElement } from "../foundation/elements.ts";
import { type LanguageName, PRESENT_LANGUAGE, translate } from "../foundation/language.ts";

/** One emoji. */
interface EmojiEntry {

  /** The emoji itself. */
  readonly sign: string;

  /** Its name. */
  readonly label: string;

  /** The number of its group. */
  readonly groupNumber: number;

  /** Everything that the search looks at, in lower case and with a space before each word. */
  readonly searchText: string;
}

/** What the open list knows about an emoji. */
type EmojiFacts = (typeof englishEmoji)[number] | (typeof germanEmoji)[number] | (typeof spanishEmoji)[number] | (typeof frenchEmoji)[number];

/** The group that contains only parts of emoji, such as skin colors. */
const PARTS_GROUP = "Parts";

/** The groups in the order of the list, where they have only numbers. */
const GROUP_NAMES: readonly string[] = ["Smileys", "People", PARTS_GROUP, "Animals and Nature", "Food and Drink", "Travel and Places", "Activities", "Objects", "Symbols", "Flags"];

/** The number of an emoji without a group. */
const NO_GROUP_NUMBER = -1;

/** Where the emoji that were used last are kept. */
const RECENT_KEY = "chatten-recent-emoji";

/** What people use before they have chosen anything. */
const FIRST_CHOICES = "👍 ❤️ 😂 😮 😢 🎉 🙏 🔥";

/** Separates the emoji in the storage. */
const SEPARATOR = " ";

/** The number of emoji that are remembered. */
const RECENT_COUNT = 16;

/** The start of a list. */
const FIRST_POSITION = 0;

/** The search waits until the person pauses. */
const SEARCH_PAUSE_IN_MILLISECONDS = 120;

/** Nothing to look for. */
const NO_QUERY = "";

/** The number of elements in an empty list. */
const NOTHING = 0;

/** The names of all emoji in each language. */
const EMOJI_LISTS: Readonly<Record<LanguageName, readonly EmojiFacts[]>> = { english: englishEmoji, german: germanEmoji, spanish: spanishEmoji, french: frenchEmoji };

/**
 * Prepares the list for the search.
 *
 * @param emojiList The emoji with their names in one language.
 * @returns The emoji in the usual order.
 */
function prepareEntries(emojiList: readonly EmojiFacts[]): readonly EmojiEntry[] {

  // Some single letters have neither a group nor further words.
  return emojiList.map((emoji) => ({
    sign: emoji.unicode,
    label: emoji.label,
    groupNumber: "group" in emoji ? emoji.group : NO_GROUP_NUMBER,
    searchText: [NO_QUERY, emoji.label, ...("tags" in emoji ? emoji.tags : [])].join(SEPARATOR).toLowerCase(),
  }));
}

/** All emoji. */
const EMOJI_ENTRIES = prepareEntries(EMOJI_LISTS[PRESENT_LANGUAGE]);

/**
 * Tells whether an emoji can stand alone.
 *
 * @param entry The emoji.
 * @returns False for letters and parts.
 */
function isComplete(entry: EmojiEntry): boolean {

  // Both kinds would only confuse people.
  return entry.groupNumber !== NO_GROUP_NUMBER && GROUP_NAMES[entry.groupNumber] !== PARTS_GROUP;
}

/**
 * Reads the emoji that were used last.
 *
 * @returns The emoji, the newest first.
 */
export function readRecentEmoji(): readonly string[] {

  // The first choices fill the free places.
  const storedText = localStorage.getItem(RECENT_KEY) ?? FIRST_CHOICES;

  // An emoji never contains a space.
  return Array.from(new Set(`${storedText}${SEPARATOR}${FIRST_CHOICES}`.split(SEPARATOR))).slice(FIRST_POSITION, RECENT_COUNT);
}

/**
 * Remembers an emoji.
 *
 * @param sign The emoji.
 * @returns Nothing.
 */
export function rememberEmoji(sign: string): void {

  // The newest one comes first.
  localStorage.setItem(RECENT_KEY, Array.from(new Set([sign, ...readRecentEmoji()])).slice(FIRST_POSITION, RECENT_COUNT).join(SEPARATOR));
}

/**
 * Finds emoji.
 *
 * @param query The words of the person.
 * @returns The emoji whose names contain them.
 */
export function searchEmoji(query: string): readonly EmojiEntry[] {

  // Capital letters make no difference, and only the start of a word counts, so that "cat" does not find "education".
  const wantedText = `${SEPARATOR}${query.trim().toLowerCase()}`;

  // Look into all words.
  return selectEntries((entry) => isComplete(entry) && entry.searchText.includes(wantedText));
}

/**
 * Selects emoji.
 *
 * @param isWanted Tells whether an emoji is wanted.
 * @returns The emoji in the usual order.
 */
function selectEntries(isWanted: (entry: EmojiEntry) => boolean): readonly EmojiEntry[] {

  // The list is sorted already.
  return EMOJI_ENTRIES.filter(isWanted);
}

/**
 * Prepares the emoji that were used last for the grid.
 *
 * @returns The emoji.
 */
function describeRecentEmoji(): readonly Pick<EmojiEntry, "sign" | "label">[] {

  // The emoji is its own name here.
  return readRecentEmoji().map((sign) => ({ sign, label: sign }));
}

/**
 * Draws emoji beside each other. One listener for all of them keeps the window quick.
 *
 * @param entries The emoji.
 * @returns The grid.
 */
function createEmojiGrid(entries: readonly Pick<EmojiEntry, "sign" | "label">[]): HTMLElement {

  // Each emoji is a button.
  return createElement(
    "div",
    { className: "emoji-grid" },
    entries.map(({ sign, label }) => createElement("button", { className: "emoji-button", text: sign, hint: label, attributes: { type: "button", "data-emoji": sign, "aria-label": label } })),
  );
}

/**
 * Draws all groups with their names.
 *
 * @returns The parts in order.
 */
function createGroups(): readonly HTMLElement[] {

  // The order of the groups is the usual one.
  return GROUP_NAMES.flatMap((groupName, groupNumber) =>
    groupName === PARTS_GROUP ? [] : [createElement("div", { className: "emoji-title", text: translate(groupName) }), createEmojiGrid(selectEntries((entry) => entry.groupNumber === groupNumber))],
  );
}

/**
 * Creates the box with all emoji.
 *
 * @param handleChoice What happens with the chosen emoji.
 * @returns The box.
 */
export function createEmojiPicker(handleChoice: (sign: string) => void): HTMLElement {

  // The emoji can be scrolled.
  const listElement = createElement("div", { className: "emoji-list" });

  // The search starts while typing.
  const searchField = createElement("input", { className: "text-field", identifier: "emoji-search", attributes: { name: "emoji-search", type: "search", placeholder: translate("Search emoji"), "aria-label": translate("Search emoji"), autocomplete: "off" } });

  // The search waits for a pause.
  const searchTimers = new Set<number>();

  /**
   * Shows what fits to the search.
   *
   * @returns Nothing.
   */
  function showResults(): void {

    // Read the words.
    const query = searchField.value;

    // Look for them.
    const foundEntries = query.trim() === NO_QUERY ? [] : searchEmoji(query);

    // Without a search, everything is there.
    if (query.trim() === NO_QUERY) {

      // The newest emoji come first.
      listElement.replaceChildren(createElement("div", { className: "emoji-title", text: translate("Used Last") }), createEmojiGrid(describeRecentEmoji()), ...createGroups());
    } else {

      // Say when nothing fits.
      listElement.replaceChildren(foundEntries.length === NOTHING ? createElement("div", { className: "emoji-title", text: translate("Nothing found") }) : createEmojiGrid(foundEntries));
    }
  }

  // Look again after each pause.
  searchField.addEventListener("input", () => {

    // Forget the earlier search.
    clearTimers(searchTimers);

    // Wait for a moment.
    searchTimers.add(window.setTimeout(showResults, SEARCH_PAUSE_IN_MILLISECONDS));
  });

  // Every button is inside of the list.
  listElement.addEventListener("click", (mouseEvent) => {

    // The space between the buttons does nothing.
    if (mouseEvent.target instanceof HTMLElement && "emoji" in mouseEvent.target.dataset) {

      // Read the emoji.
      const sign = mouseEvent.target.textContent;

      // Offer it first the next time.
      rememberEmoji(sign);

      // Use it.
      handleChoice(sign);
    }
  });

  // Show everything.
  showResults();

  // The search stays above the list.
  return createElement("div", { className: "emoji-picker" }, [searchField, listElement]);
}

/**
 * Creates a small row with the emoji that were used last.
 *
 * @param signs The emoji.
 * @param handleChoice What happens with the chosen emoji.
 * @returns The buttons.
 */
export function createEmojiRow(signs: readonly string[], handleChoice: (sign: string) => void): readonly HTMLElement[] {

  // Each emoji is a button.
  return signs.map((sign) => createButton({ className: "emoji-button", text: sign, attributes: { "data-emoji": sign } }, () => handleChoice(sign)));
}
