/**
 * Small switches that belong to this computer and count for all windows.
 */

/** The switches with the places where they are kept. */
const SWITCH_KEYS = {
  typingSigns: "chatten-typing-signs",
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
