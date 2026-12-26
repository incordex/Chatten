/**
 * Writes times and days the way the person at this computer is used to.
 */

// Only two words are not known by the system.
import { findFirst } from "@incordex/primitives";
import { PRESENT_LOCALE, translate } from "./language.ts";

/** The time of a message, with twelve or twenty-four hours. */
const TIME_FORMAT = new Intl.DateTimeFormat(PRESENT_LOCALE, { hour: "numeric", minute: "2-digit" });

/** The day and the exact time, for the text under the mouse. */
const EXACT_FORMAT = new Intl.DateTimeFormat(PRESENT_LOCALE, { dateStyle: "full", timeStyle: "medium" });

/** A day of this year. */
const NEAR_DAY_FORMAT = new Intl.DateTimeFormat(PRESENT_LOCALE, { weekday: "long", month: "long", day: "numeric" });

/** A day of another year. */
const FAR_DAY_FORMAT = new Intl.DateTimeFormat(PRESENT_LOCALE, { weekday: "long", year: "numeric", month: "long", day: "numeric" });

/** Words such as "in 40 seconds". */
const REST_FORMAT = new Intl.RelativeTimeFormat(PRESENT_LOCALE);

/** The shortest unit of a duration. */
const SHORTEST_UNIT = { unit: "second", milliseconds: 1_000 } as const;

/** The longer units, from the longest to the shortest. */
const LONGER_UNITS = [
  { unit: "hour", milliseconds: 3_600_000 },
  { unit: "minute", milliseconds: 60_000 },
] as const;

/** One of the units. */
type DurationUnit = typeof SHORTEST_UNIT | (typeof LONGER_UNITS)[number];

/** Nothing takes less than this. */
const ONE_UNIT = 1;

/** One day back. */
const ONE_DAY = 1;

/**
 * Chooses the unit for a duration.
 *
 * @param duration The duration in milliseconds.
 * @returns The longest unit that fits at least once, or the shortest one.
 */
function chooseUnit(duration: number): DurationUnit {

  // The list starts with the longest one.
  const fittingUnit = findFirst(LONGER_UNITS, ({ milliseconds }) => duration >= milliseconds);

  // Less than a second is a second.
  return fittingUnit.isPresent ? fittingUnit.value : SHORTEST_UNIT;
}

/**
 * Writes how long something took.
 *
 * @param duration The duration in milliseconds.
 * @returns Words such as "5 minutes".
 */
export function describeDuration(duration: number): string {

  // One unit is exact enough.
  const { unit, milliseconds } = chooseUnit(duration);

  // The system knows the words and their plural.
  return new Intl.NumberFormat(PRESENT_LOCALE, { style: "unit", unit, unitDisplay: "long", maximumFractionDigits: 0 }).format(Math.max(Math.round(duration / milliseconds), ONE_UNIT));
}

/**
 * Writes when something happens.
 *
 * @param rest The time until then in milliseconds.
 * @returns Words such as "in 40 seconds".
 */
export function describeRest(rest: number): string {

  // One unit is exact enough.
  const { unit, milliseconds } = chooseUnit(rest);

  // Nobody should wait longer than promised.
  return REST_FORMAT.format(Math.max(Math.ceil(rest / milliseconds), ONE_UNIT), unit);
}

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
