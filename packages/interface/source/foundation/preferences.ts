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
    change: (value) => localStorage.setItem(key, value),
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
export const quietMode = createPreference("chatten-quiet-mode", ["off", "on"]);

/** How loud the sounds are. */
export const soundVolume = createPreference("chatten-sound-volume", ["normal", "quiet", "loud", "off"]);

/** After how many minutes without the mouse and the keyboard the person counts as away. */
export const automaticAway = createPreference("chatten-automatic-away", ["10", "5", "30", "off"]);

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
