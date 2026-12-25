/**
 * Reads and writes single lines of the IRC protocol.
 */

// The shared tools for patterns and lists.
import { readPatternGroups } from "@chatten/foundation";
import { readElement } from "@incordex/primitives";

/** Splits a line into its tags, its source, its command and its parameters. */
const LINE_PATTERN = /^(?:@(?<tags>[^ ]+) +)?(?::(?<source>[^ ]+) +)?(?<command>[^ ]+)(?<rest>.*)$/su;

/** Finds the parameters. The last one may contain spaces when a colon stands in front of it. */
const PARAMETER_PATTERN = / +(?::(?<trailing>.*)|(?<middle>[^ ]+))/gsu;

/** Characters that would start a new command. */
const LINE_BREAKS = /[\r\n\0]/gu;

/** Separates the tags of a line. */
const TAG_SEPARATOR = ";";

/** Separates the name of a tag from its value. */
const TAG_VALUE_SEPARATOR = "=";

/** Separates the nickname from the rest of a source. */
const NICKNAME_SEPARATOR = "!";

/** The position of the part in front of a separator. */
const FRONT_PART = 0;

/** The text that stands for a missing part of a line. */
const NO_TEXT = "";

/** One line from the server. */
export interface IrcLine {

  /** Additional facts, for example the account of the sender. */
  readonly tags: ReadonlyMap<string, string>;

  /** The nickname of the sender, or the name of the server. */
  readonly sender: string;

  /** The command or the three digits of a reply. */
  readonly command: string;

  /** The parameters in order. */
  readonly parameters: readonly string[];
}

/**
 * Splits one tag into its name and its value.
 *
 * @param tagText The tag.
 * @returns The name and the value.
 */
function parseTag(tagText: string): readonly [string, string] {

  // Account names never contain a separator, so the simple split is enough.
  const [name = NO_TEXT, value = NO_TEXT] = tagText.split(TAG_VALUE_SEPARATOR);

  // Return the pair for the map.
  return [name, value];
}

/**
 * Splits all tags.
 *
 * @param tagsText The tags of a line.
 * @returns The names and values.
 */
function parseTags(tagsText: string): readonly (readonly [string, string])[] {

  // Each tag stands on its own.
  return tagsText.split(TAG_SEPARATOR).map((tagText) => parseTag(tagText));
}

/**
 * Splits the parameters.
 *
 * @param restText Everything after the command.
 * @returns The parameters in order.
 */
function parseParameters(restText: string): readonly string[] {

  // Exactly one of the two groups holds each parameter.
  return Array.from(restText.matchAll(PARAMETER_PATTERN), ({ groups: { trailing = NO_TEXT, middle = NO_TEXT } = {} }) => `${middle}${trailing}`);
}

/**
 * Reads one line.
 *
 * @param lineText The line without its line break.
 * @returns The parts of the line. An unreadable line has an empty command.
 */
export function parseIrcLine(lineText: string): IrcLine {

  // Missing parts become empty texts.
  const { tags = NO_TEXT, source = NO_TEXT, command = NO_TEXT, rest = NO_TEXT } = readPatternGroups(LINE_PATTERN, lineText);

  // Hide everything that the program does not need.
  return { tags: new Map(parseTags(tags)), sender: readElement(source.split(NICKNAME_SEPARATOR), FRONT_PART), command: command.toUpperCase(), parameters: parseParameters(rest) };
}

/**
 * Writes one line.
 *
 * @param command The command.
 * @param middleParameters The parameters without spaces.
 * @param trailingParameter The last parameter, which may contain spaces.
 * @returns The line without its line break.
 */
export function formatIrcLine(command: string, middleParameters: readonly string[], trailingParameter: string): string {

  // Line breaks inside of a parameter would let its writer send commands of their own.
  return `${[command, ...middleParameters].join(" ")} :${trailingParameter}`.replace(LINE_BREAKS, " ");
}
