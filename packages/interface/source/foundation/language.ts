/**
 * The words of the interface. Every text is written in English in the code, with names in braces.
 */

// The desk sends texts in the same form.
import type { TextValues } from "@chatten/desk-protocol";
import { findFirst } from "@incordex/primitives";
import frenchTexts from "../languages/french.json";
import germanTexts from "../languages/german.json";
import spanishTexts from "../languages/spanish.json";
import { language } from "./preferences.ts";

/** A language that Chatten speaks. */
export type LanguageName = "english" | "german" | "spanish" | "french";

/** The translations by their English texts. */
export type Dictionary = Readonly<Record<string, string>>;

/** The languages with their texts. English needs none, because the code is written in it. */
export const DICTIONARIES: Readonly<Record<LanguageName, Dictionary>> = { english: {}, german: germanTexts, spanish: spanishTexts, french: frenchTexts };

/** The languages in their own words, because nobody has to read a foreign one to find the own. */
export const LANGUAGE_NAMES: Readonly<Record<LanguageName, string>> = { english: "English", german: "Deutsch", spanish: "Español", french: "Français" };

/** The languages with the short names that systems use. */
const LANGUAGE_CODES: Readonly<Record<LanguageName, string>> = { english: "en", german: "de", spanish: "es", french: "fr" };

/** The language of everybody whose own language is missing. */
const STANDARD_LANGUAGE = "english";

/** Separates a language from its country, as in "de-AT". */
const COUNTRY_SEPARATOR = "-";

/** The name of the storage of a window. Tests have none. */
const STORAGE_NAME = "localStorage";

/** Finds the names in braces. */
const NAME_PATTERN = /\{([a-zA-Z]+)\}/gu;

/** A text without names. */
const NO_VALUES: TextValues = {};

/** All languages in the order of the settings. */
export const ALL_LANGUAGES = ["english", "german", "spanish", "french"] as const;

/**
 * Chooses the language for the settings of a system.
 *
 * @param systemLocale The language of the system, for example "de-AT".
 * @returns The same language when Chatten speaks it, and English otherwise.
 */
export function chooseLanguage(systemLocale: string): LanguageName {

  // The country makes no difference for the words.
  const [code] = systemLocale.toLowerCase().split(COUNTRY_SEPARATOR);

  // Look for it.
  const knownLanguage = findFirst(ALL_LANGUAGES, (languageName) => LANGUAGE_CODES[languageName] === code);

  // Most people of the world read some English.
  return knownLanguage.isPresent ? knownLanguage.value : STANDARD_LANGUAGE;
}

/**
 * Finds the way to write times and numbers.
 *
 * @param systemLocale The language of the system, for example "de-AT".
 * @param chosenLanguage The choice of the person.
 * @returns The language with its country, where the country is known.
 */
export function chooseLocale(systemLocale: string, chosenLanguage: LanguageName | "system"): string {

  // People who read German in Austria want Austrian dates.
  return chosenLanguage === "system" || chooseLanguage(systemLocale) === chosenLanguage ? systemLocale : LANGUAGE_CODES[chosenLanguage];
}

/**
 * Reads the choice of the person.
 *
 * @returns The language, or the wish to follow the system.
 */
function readChoice(): LanguageName | "system" {

  // Without a window, there is no choice.
  return STORAGE_NAME in globalThis ? language.read() : STANDARD_LANGUAGE;
}

/**
 * Reads the language of the system.
 *
 * @returns The language, for example "de-AT".
 */
function readSystemLocale(): string {

  // Tests of single parts have no window, so they speak English.
  return STORAGE_NAME in globalThis ? navigator.language : LANGUAGE_CODES[STANDARD_LANGUAGE];
}

/** The way to write times and numbers in this window. A window keeps its language until it closes. */
export const PRESENT_LOCALE = chooseLocale(readSystemLocale(), readChoice());

/** The language of this window. */
export const PRESENT_LANGUAGE = chooseLanguage(PRESENT_LOCALE);

/**
 * Puts the values into a text.
 *
 * @param text The text with names in braces.
 * @param values The values by name.
 * @returns The finished text.
 */
export function fillIn(text: string, values: TextValues): string {

  // A name without a value stays visible, so that the mistake is found.
  return text.replaceAll(NAME_PATTERN, (placeholder, name: string) => values[name] ?? placeholder);
}

/**
 * Says something in the language of the person.
 *
 * @param text The English text, with names in braces.
 * @param values The values by name.
 * @returns The finished text.
 */
export function translate(text: string, values: TextValues = NO_VALUES): string {

  // A missing translation leaves the English words, which is better than nothing.
  return fillIn(DICTIONARIES[PRESENT_LANGUAGE][text] ?? text, values);
}

/**
 * Finds the short name of the language of this window, for screen readers.
 *
 * @returns The short name, for example "de".
 */
export function readLanguageCode(): string {

  // The page carries it.
  return LANGUAGE_CODES[PRESENT_LANGUAGE];
}
