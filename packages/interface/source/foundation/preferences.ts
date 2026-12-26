/**
 * Small switches that belong to this computer and count for all windows.
 */

/** The switches with the places where they are kept. */
const SWITCH_KEYS = {
  typingSigns: "chatten-typing-signs",
  readSigns: "chatten-read-signs",
  notifications: "chatten-notifications",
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

/** How messages stand in a chat: in groups with pictures, or one line for each as in the nineties. */
export type MessageLayout = "grouped" | "classic";

/** Where the layout is kept. */
const LAYOUT_KEY = "chatten-message-layout";

/** The value for the lines of the nineties. */
const CLASSIC_LAYOUT = "classic";

/**
 * Reads how messages stand in a chat.
 *
 * @returns The layout.
 */
export function readMessageLayout(): MessageLayout {

  // Groups are easier to read, so they are the standard.
  return localStorage.getItem(LAYOUT_KEY) === CLASSIC_LAYOUT ? "classic" : "grouped";
}

/**
 * Changes how messages stand in all chats.
 *
 * @param layout The layout.
 * @returns Nothing.
 */
export function changeMessageLayout(layout: MessageLayout): void {

  // Open windows notice the change of the storage.
  localStorage.setItem(LAYOUT_KEY, layout);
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
