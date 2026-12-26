/**
 * Tests that every text of the program exists in every language.
 */

// The test runner, the reader for TypeScript, and the languages.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Glob } from "bun";
import { createSourceFile, forEachChild, isNoSubstitutionTemplateLiteral, isStringLiteral, type Node, ScriptTarget } from "typescript";
import { showGroupNames } from "../source/foundation/group-names.ts";
import { chooseLanguage, chooseLocale, DICTIONARIES, type Dictionary } from "../source/foundation/language.ts";

/** The folder with all packages. */
const PACKAGES_FOLDER = join(import.meta.dir, "../..");

/** The files with texts for people. */
const SOURCE_FILES = new Glob("{interface,desk,irc-client,archive}/source/**/*.ts");

/** The files with other sentences: drawings, and the saved page. */
const FILES_WITHOUT_TEXTS = /(?:drawings|smileys|chat-file)\.ts$/u;

/** A text for people is a sentence with a capital letter, or it begins with a name in braces. */
const SENTENCE_PATTERN = /^(?:[^a-z<]*[A-Z][a-z']+[ ,.!:].*[a-z]|"?\{[a-z]+\}.*[a-z]{2})/su;

/** The last word to the IRC server. No person reads it. */
const SERVER_FAREWELL = "Signed off";

/** Finds the names in braces. */
const NAME_PATTERN = /\{[a-zA-Z]+\}/gu;

/** A call of the function for the language of the person. */
const TRANSLATE_CALL = "translate(";

/** The languages with a dictionary of their own. */
const TRANSLATIONS = [DICTIONARIES.german, DICTIONARIES.spanish, DICTIONARIES.french];

/** The number of parts of a text that a call of the function has in front of it. */
const CALL_LENGTH = TRANSLATE_CALL.length;

/**
 * Collects the texts below a part of a file.
 *
 * @param part The part.
 * @param sourceText The whole file.
 * @returns The texts for people.
 */
function collectTexts(part: Node, sourceText: string): readonly string[] {

  // The parts below this one.
  const children: Node[] = [];

  // Collect them.
  forEachChild(part, (child) => {

    // The order does not matter.
    children.push(child);
  });

  // Only two kinds of parts are texts without anything between them.
  const texts = isStringLiteral(part) || isNoSubstitutionTemplateLiteral(part) ? [part.text] : [];

  // Everything inside of the function counts, and every sentence somewhere else.
  const isTranslated = sourceText.slice(part.getStart() - CALL_LENGTH, part.getStart()) === TRANSLATE_CALL;

  // Look into the parts below too.
  return [...selectTexts(texts, isTranslated), ...collectAllTexts(children, sourceText)];
}

/**
 * Collects the texts of several parts.
 *
 * @param parts The parts.
 * @param sourceText The whole file.
 * @returns The texts for people.
 */
function collectAllTexts(parts: readonly Node[], sourceText: string): readonly string[] {

  // Each part can have further parts.
  return parts.flatMap((part) => collectTexts(part, sourceText));
}

/**
 * Selects texts for people.
 *
 * @param texts Texts of the code.
 * @param isTranslated Whether the code translates them right here.
 * @returns The texts that need a translation.
 */
function selectTexts(texts: readonly string[], isTranslated: boolean): readonly string[] {

  // Names of files and styles need none.
  return texts.filter((text) => isTranslated || (SENTENCE_PATTERN.test(text) && text !== SERVER_FAREWELL));
}

/**
 * Reads the texts of one file.
 *
 * @param fileName The file.
 * @returns The texts for people.
 */
function readTexts(fileName: string): readonly string[] {

  // Read the code.
  const sourceText = readFileSync(join(PACKAGES_FOLDER, fileName), "utf8");

  // Understand it.
  return collectTexts(createSourceFile(fileName, sourceText, ScriptTarget.Latest, true), sourceText);
}

/**
 * Lists the files with texts.
 *
 * @returns The names of the files.
 */
function listFiles(): readonly string[] {

  // Drawings are long texts too, but nobody reads them.
  return Array.from(SOURCE_FILES.scanSync(PACKAGES_FOLDER)).filter((fileName) => !FILES_WITHOUT_TEXTS.test(fileName));
}

/**
 * Reads all texts of the program.
 *
 * @returns The texts, each of them once.
 */
function readAllTexts(): readonly string[] {

  // Many texts stand in more than one place.
  return Array.from(new Set(listFiles().flatMap(readTexts)));
}

/**
 * Lists the texts that a language does not know.
 *
 * @param dictionary The language.
 * @param texts All texts.
 * @returns The missing ones.
 */
function listMissingTexts(dictionary: Dictionary, texts: readonly string[]): readonly string[] {

  // An empty translation would be worse than none.
  return texts.filter((text) => !dictionary[text]);
}

/**
 * Lists the names in braces.
 *
 * @param text A text.
 * @returns The names in the order of the alphabet.
 */
function listNames(text: string): readonly string[] {

  // A language can use another order.
  return Array.from(text.match(NAME_PATTERN) ?? []).toSorted();
}

/**
 * Lists the translations that have lost a name in braces, or invented one.
 *
 * @param dictionary The language.
 * @returns The English texts.
 */
function listBrokenTexts(dictionary: Dictionary): readonly string[] {

  // Compare each pair.
  return Object.keys(dictionary).filter((text) => !Bun.deepEquals(listNames(text), listNames(dictionary[text] ?? "")));
}

/**
 * Lists the missing texts of all languages.
 *
 * @param texts All texts.
 * @returns One list for each language.
 */
function listAllMissingTexts(texts: readonly string[]): readonly (readonly string[])[] {

  // Every language counts.
  return TRANSLATIONS.map((dictionary) => listMissingTexts(dictionary, texts));
}

/**
 * Lists the broken translations of all languages.
 *
 * @returns One list for each language.
 */
function listAllBrokenTexts(): readonly (readonly string[])[] {

  // Every language counts.
  return TRANSLATIONS.map(listBrokenTexts);
}

/**
 * Lists the English texts that one language knows.
 *
 * @param dictionary The language.
 * @returns The texts in the order of the alphabet.
 */
function listKeys(dictionary: Dictionary): readonly string[] {

  // The order of the file does not matter.
  return Object.keys(dictionary).toSorted();
}

/**
 * Lists the English texts that the languages know.
 *
 * @returns One list for each language.
 */
function listAllKeys(): readonly (readonly string[])[] {

  // Every language counts.
  return TRANSLATIONS.map(listKeys);
}

/**
 * Chooses the languages for several systems.
 *
 * @param systemLocales The languages of the systems.
 * @returns The languages of Chatten.
 */
function chooseLanguages(systemLocales: readonly string[]): readonly string[] {

  // One after the other.
  return systemLocales.map(chooseLanguage);
}

// Without this, a new text stays English in every other language, and nobody notices.
test("every text exists in every language", () => {

  // Read the code itself.
  const texts = readAllTexts();

  // The reader has to find something.
  expect(texts).toContain("Sign On");

  // Compare it with each language.
  expect(listAllMissingTexts(texts)).toEqual([[], [], []]);
});

// A name without its braces would show up as a hole in the sentence.
test("translations keep the names in braces", () => {

  // Look at each language.
  expect(listAllBrokenTexts()).toEqual([[], [], []]);
});

// Languages have to be complete in both directions.
test("all languages have the same texts", () => {

  // German is the measure.
  const [germanKeys = []] = listAllKeys();

  // Compare all of them with it.
  expect(listAllKeys()).toEqual([germanKeys, germanKeys, germanKeys]);
});

// The system says "de-AT", and Chatten knows only "de".
test("the language of the system is followed", () => {

  // Unknown languages end at English.
  expect(chooseLanguages(["de-AT", "ES", "fr-CA", "it-IT", ""])).toEqual(["german", "spanish", "french", "english", "english"]);

  // The country stays important for dates.
  expect([chooseLocale("de-AT", "system"), chooseLocale("de-AT", "german"), chooseLocale("de-AT", "french"), chooseLocale("en-GB", "english")]).toEqual(["de-AT", "de-AT", "fr", "en-GB"]);
});

// English needs no dictionary.
test("groups of the person keep their names", () => {

  // Nothing changes.
  expect(showGroupNames(["Family", "Open"])).toEqual(["Family", "Open"]);
});
