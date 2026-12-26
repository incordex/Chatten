/**
 * Writes times and days the way the person at this computer is used to.
 */

// Only two words are not known by the system.
import { translate } from "./language.ts";

/** The time of a message, with twelve or twenty-four hours. */
const TIME_FORMAT = new Intl.DateTimeFormat(navigator.language, { hour: "numeric", minute: "2-digit" });

/** The day and the exact time, for the text under the mouse. */
const EXACT_FORMAT = new Intl.DateTimeFormat(navigator.language, { dateStyle: "full", timeStyle: "medium" });

/** A day of this year. */
const NEAR_DAY_FORMAT = new Intl.DateTimeFormat(navigator.language, { weekday: "long", month: "long", day: "numeric" });

/** A day of another year. */
const FAR_DAY_FORMAT = new Intl.DateTimeFormat(navigator.language, { weekday: "long", year: "numeric", month: "long", day: "numeric" });

/** One day back. */
const ONE_DAY = 1;

/**
 * Writes a time.
 *
 * @param moment The moment in milliseconds.
 * @returns The hour and the minute.
 */
export function describeTime(moment: number): string {

  // Seconds matter to nobody.
  return TIME_FORMAT.format(moment);
}

/**
 * Writes a moment with everything.
 *
 * @param moment The moment in milliseconds.
 * @returns The day and the exact time.
 */
export function describeExactTime(moment: number): string {

  // Somebody wants to know it exactly.
  return EXACT_FORMAT.format(moment);
}

/**
 * Finds the day of a moment on the calendar of this computer.
 *
 * @param moment The moment in milliseconds.
 * @returns A text that is the same for the whole day.
 */
export function nameDay(moment: number): string {

  // This text also names the line in the list.
  return new Date(moment).toDateString();
}

/**
 * Finds the start of the day before.
 *
 * @param moment The moment in milliseconds.
 * @returns A moment on the day before.
 */
function goBackOneDay(moment: number): number {

  // The calendar knows that some days have twenty-three hours.
  const day = new Date(moment);

  // Go back.
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() - ONE_DAY).getTime();
}

/**
 * Writes a day.
 *
 * @param moment A moment on that day.
 * @param presentMoment The present moment.
 * @returns The day in words.
 */
export function describeDay(moment: number, presentMoment: number = Date.now()): string {

  // Most messages are from today.
  if (nameDay(moment) === nameDay(presentMoment)) {

    // One word is enough.
    return translate("Today");
  }

  // The day before has a word too.
  if (nameDay(moment) === nameDay(goBackOneDay(presentMoment))) {

    // One word is enough.
    return translate("Yesterday");
  }

  // The year matters only when it is another one.
  return new Date(moment).getFullYear() === new Date(presentMoment).getFullYear() ? NEAR_DAY_FORMAT.format(moment) : FAR_DAY_FORMAT.format(moment);
}

/**
 * Writes when a buddy was online most recently.
 *
 * @param moment The moment in milliseconds.
 * @param presentMoment The present moment.
 * @returns The words.
 */
export function describeLastSeen(moment: number, presentMoment: number = Date.now()): string {

  // Within a day, the time matters.
  return translate("Last seen: {time}", { time: nameDay(moment) === nameDay(presentMoment) ? describeTime(moment) : describeDay(moment, presentMoment) });
}
