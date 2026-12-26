/**
 * The backgrounds for a chat, as small pictures of themselves.
 */

// The elements and the names.
import { createButton, createElement } from "../foundation/elements.ts";
import { translate } from "../foundation/language.ts";
import { type Wallpaper, WALLPAPERS } from "../foundation/preferences.ts";

/** The names for people. */
const WALLPAPER_NAMES: Readonly<Record<Wallpaper, string>> = { none: "None", dots: "Dots", squares: "Squares", waves: "Waves", sky: "Sky", meadow: "Meadow", sunset: "Sunset" };

/**
 * Creates the fields with all backgrounds.
 *
 * @param presentWallpaper The present background.
 * @param handleChoice What happens with the chosen one.
 * @returns The fields.
 */
export function createWallpaperFields(presentWallpaper: Wallpaper, handleChoice: (wallpaper: Wallpaper) => void): HTMLElement {

  // Every field looks like a small chat.
  return createElement(
    "div",
    { className: "wallpaper-grid" },
    WALLPAPERS.map((wallpaper) =>
      createButton({ className: "wallpaper-field transcript", text: translate(WALLPAPER_NAMES[wallpaper]), attributes: { "data-wallpaper": wallpaper, "aria-pressed": String(wallpaper === presentWallpaper) } }, () => handleChoice(wallpaper)),
    ),
  );
}
