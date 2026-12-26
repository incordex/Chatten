/**
 * Small switches that belong to this computer and count for all windows.
 */

// A kept value can be missing.
import { findFirst } from "@incordex/primitives";

/** The switches with the places where they are kept. */
const SWITCH_KEYS = {
  typingSigns: "chatten-typing-signs",
  readSigns: "chatten-read-signs",
  notifications: "chatten-notifications",
  doorSounds: "chatten-door-sounds",
  trayExplanation: "chatten-tray-explanation",
} as const;

/** The value of a switch that somebody has turned off. Everything else counts as on. */
const OFF_VALUE = "off";

/** The value of a switch that somebody has turned on again. */
const ON_VALUE = "on";

/** The name of a switch. */
export type SwitchName = keyof typeof SWITCH_KEYS;

/**
 * Reads a switch.
 *
 * @param switchName The switch.
 * @returns True until somebody turns it off.
 */
export function isSwitchedOn(switchName: SwitchName): boolean {

  // The storage is shared by all windows.
  return localStorage.getItem(SWITCH_KEYS[switchName]) !== OFF_VALUE;
}

/**
 * Turns a switch.
 *
 * @param switchName The switch.
 * @param isOn The new position.
 * @returns Nothing.
 */
export function changeSwitch(switchName: SwitchName, isOn: boolean): void {

  // Every window reads the switch when it needs it.
  localStorage.setItem(SWITCH_KEYS[switchName], isOn ? ON_VALUE : OFF_VALUE);
}

/** A setting with a few choices. */
export interface Preference<Value extends string> {

  /** Reads the present choice. */
  readonly read: () => Value;

  /** Changes the choice in all windows. */
  readonly change: (value: Value) => void;
}

/**
 * Creates a setting with a few choices.
 *
 * @param key Where the choice is kept.
 * @param values All choices. The first one counts until somebody chooses.
 * @returns The setting.
 */
function createPreference<Value extends string>(key: string, values: readonly [Value, ...Value[]]): Preference<Value> {

  // The first one is the standard.
  const [standardValue] = values;

  // The storage is shared by all windows.
  return {
    read: () => {

      // An older or newer version can have written something else.
      const keptValue = findFirst(values, (value) => value === localStorage.getItem(key));

      // Use the standard in that case.
      return keptValue.isPresent ? keptValue.value : standardValue;
    },
    change: (value) => {

      // Other windows hear about it from the browser.
      localStorage.setItem(key, value);

      // This window gets no event for its own change, so send one.
      dispatchEvent(new Event("storage"));
    },
  };
}

/** How messages stand in a chat: in groups with pictures, or one line for each as in the nineties. */
export const messageLayout = createPreference("chatten-message-layout", ["grouped", "classic"]);

/** The order inside of a group: who can be reached first, by name, or by the newest message. */
export const buddyOrder = createPreference("chatten-buddy-order", ["presence", "name", "newest"]);

/** Whether buddies have a second line and a large picture. */
export const listDensity = createPreference("chatten-list-density", ["roomy", "compact"]);

/** Whether groups without anybody online are visible. */
export const emptyGroups = createPreference("chatten-empty-groups", ["hidden", "visible"]);

/** Whether Chatten makes no sounds, opens no windows and shows no notifications. */
const quietMode = createPreference("chatten-quiet-mode", ["off", "on"]);

/** Where the end of the quiet time is kept. */
const QUIET_END_KEY = "chatten-quiet-end";

/** The quiet time has no end. */
const NO_END = 0;

/** One hour. */
const HOUR_IN_MILLISECONDS = 3_600_000;

/**
 * Tells whether Chatten has to be quiet right now.
 *
 * @returns True until the person ends the quiet time, or until its hour is over.
 */
export function isQuietNow(): boolean {

  // Without an end, it stays quiet.
  const quietEnd = Number(localStorage.getItem(QUIET_END_KEY) ?? NO_END);

  // Compare it with the clock.
  return quietMode.read() === "on" && (quietEnd === NO_END || Date.now() < quietEnd);
}

/**
 * Starts or ends the quiet time.
 *
 * @param choice Whether it ends, lasts for one hour, or stays.
 * @returns Nothing.
 */
export function changeQuietTime(choice: "off" | "hour" | "on"): void {

  // The end comes first, because the change of the mode tells all windows.
  localStorage.setItem(QUIET_END_KEY, String(choice === "hour" ? Date.now() + HOUR_IN_MILLISECONDS : NO_END));

  // Start or end it.
  quietMode.change(choice === "off" ? "off" : "on");
}

/** Whether Chatten is quiet, as a setting for the settings window. */
export const quietTime: Preference<"off" | "on"> = { read: () => (isQuietNow() ? "on" : "off"), change: changeQuietTime };

/** How loud the sounds are. */
export const soundVolume = createPreference("chatten-sound-volume", ["normal", "quiet", "loud", "off"]);

/** After how many minutes without the mouse and the keyboard the person counts as away. */
export const automaticAway = createPreference("chatten-automatic-away", ["10", "5", "30", "off"]);

/** The main color of all windows. */
export const accentColor = createPreference("chatten-accent-color", ["blue", "teal", "violet", "rose", "orange", "graphite"]);

/** The colors and edges of windows in the light theme. */
export const colorSet = createPreference("chatten-color-set", ["modern", "nineties", "wheat", "plum"]);

/** How large everything is. */
export const textSize = createPreference("chatten-text-size", ["normal", "small", "large", "huge"]);

/** Whether every chat has a window of its own, or all chats share one. */
export const chatWindows = createPreference("chatten-chat-windows", ["separate", "tabs"]);

/** Whether the buddy list stays in front of all other programs. */
export const listInFront = createPreference("chatten-list-in-front", ["off", "on"]);

/** Whether the buddy list sticks to the edge of the screen. */
export const listAtEdge = createPreference("chatten-list-at-edge", ["on", "off"]);

/** The language of all windows. */
export const language = createPreference("chatten-language", ["system", "english", "german", "spanish", "french"]);

/** Whether Chatten signs on by itself with the password that the system keeps. */
export const stayingOn = createPreference("chatten-staying-on", ["off", "on"]);

/** Whether the computer stays awake while somebody is signed on. */
export const keepingAwake = createPreference("chatten-keeping-awake", ["off", "on"]);

/** The backgrounds of a chat. */
export const WALLPAPERS = ["none", "dots", "squares", "waves", "sky", "meadow", "sunset"] as const;

/** The name of a background. */
export type Wallpaper = (typeof WALLPAPERS)[number];

/**
 * Finds the setting for the background of one chat.
 *
 * @param screenName The buddy.
 * @returns The setting. Only this computer knows it.
 */
export function findWallpaper(screenName: string): Preference<Wallpaper> {

  // Capital letters make no difference.
  return createPreference(`chatten-wallpaper/${screenName.toLowerCase()}`, WALLPAPERS);
}

/** Where the folded groups are kept. */
const FOLDED_KEY = "chatten-folded-groups";

/** No group is folded. */
const NO_GROUPS = "[]";

/**
 * Reads which groups of the buddy list are folded.
 *
 * @returns The names.
 */
export function readFoldedGroups(): ReadonlySet<string> {

  // Only this program writes here.
  return new Set(JSON.parse(localStorage.getItem(FOLDED_KEY) ?? NO_GROUPS) as readonly string[]);
}

/**
 * Folds a group, or unfolds it.
 *
 * @param groupName The group.
 * @returns Nothing.
 */
export function toggleFoldedGroup(groupName: string): void {

  // Start with the present state.
  const foldedGroups = new Set(readFoldedGroups());

  // The set reports whether the group was folded.
  if (!foldedGroups.delete(groupName)) {

    // Fold it.
    foldedGroups.add(groupName);
  }

  // It is the same at the next start.
  localStorage.setItem(FOLDED_KEY, JSON.stringify(Array.from(foldedGroups)));
}

/**
 * Calls a function now and whenever another window has changed a preference.
 *
 * @param showPreferences Shows the preferences in this window.
 * @returns Nothing.
 */
export function followPreferences(showPreferences: () => void): void {

  // Start with the present state.
  showPreferences();

  // Another window can change it.
  addEventListener("storage", showPreferences);

  // Some systems do not report changes of other windows, so look again when the person comes back.
  addEventListener("focus", showPreferences);
}
