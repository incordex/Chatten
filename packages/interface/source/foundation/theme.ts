/**
 * The light and the dark theme. The choice belongs to this computer and counts for all windows.
 */

// The color sets have empty windows of their own color.
import { colorSet } from "./preferences.ts";

/** What people can choose. */
export type ThemeChoice = "system" | "light" | "dark";

/** What a window shows. */
type Theme = "light" | "dark";

/** Where the choice is kept. */
const CHOICE_KEY = "chatten-theme";

/** Stands for a missing choice. */
const NO_CHOICE = "";

/** Asks the system for its theme. */
const DARK_SYSTEM_QUERY = "(prefers-color-scheme: dark)";

/** The color of a window before its page is drawn. These are the face colors of the style sheet, so that nothing flashes. */
const FACE_COLORS = { modern: "#eceff4", nineties: "#c6c6c6", wheat: "#efe6d2", plum: "#e6dfea" } as const;

/** The same color in the dark theme, where all color sets are equal. */
const DARK_FACE_COLOR = "#171c27";

/**
 * Reads the choice.
 *
 * @returns The choice. Without one, Chatten follows the system.
 */
export function readThemeChoice(): ThemeChoice {

  // The storage is shared by all windows.
  const choice = localStorage.getItem(CHOICE_KEY) ?? NO_CHOICE;

  // Anything else stands for the system.
  return choice === "light" || choice === "dark" ? choice : "system";
}

/**
 * Finds out which theme counts right now.
 *
 * @returns The theme.
 */
function computeTheme(): Theme {

  // Read the choice.
  const choice = readThemeChoice();

  // The system decides only when nothing else is chosen.
  if (choice === "system") {

    // Follow the system.
    return matchMedia(DARK_SYSTEM_QUERY).matches ? "dark" : "light";
  }

  // Follow the person.
  return choice;
}

/**
 * Tells the color of an empty window.
 *
 * @returns The color.
 */
export function readFaceColor(): string {

  // Look it up.
  return computeTheme() === "dark" ? DARK_FACE_COLOR : FACE_COLORS[colorSet.read()];
}

/**
 * Shows the theme in this window.
 *
 * @returns Nothing.
 */
function showTheme(): void {

  // The style sheet does the rest.
  document.documentElement.dataset["theme"] = computeTheme();
}

/**
 * Changes the theme of all windows.
 *
 * @param choice The choice.
 * @returns Nothing.
 */
export function changeTheme(choice: ThemeChoice): void {

  // The other windows notice the change of the storage.
  localStorage.setItem(CHOICE_KEY, choice);

  // This window gets no event for its own change.
  showTheme();
}

/**
 * Shows the theme, and follows every later change.
 *
 * @returns Nothing.
 */
export function followTheme(): void {

  // Start with the current theme.
  showTheme();

  // The system can change between day and night.
  matchMedia(DARK_SYSTEM_QUERY).addEventListener("change", showTheme);

  // Another window can change the choice.
  addEventListener("storage", showTheme);

  // Paper is white.
  addEventListener("beforeprint", () => {

    // Dark areas would only waste ink.
    document.documentElement.dataset["theme"] = "light";
  });

  // Go back to the colors of the person.
  addEventListener("afterprint", showTheme);

  // Some systems do not report changes of other windows, so look again when the person comes back.
  addEventListener("focus", showTheme);
}
