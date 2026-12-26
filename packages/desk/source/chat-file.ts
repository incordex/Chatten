/**
 * Writes a chat into a file that other programs can read.
 */

// The native tools for files, and the chat.
import { existsSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, parse } from "node:path";
import type { StoredContact, StoredMessage } from "@chatten/account-store";
import type { SaveChatCommand } from "@chatten/desk-protocol";
import { cleanFileName, describeMessage } from "@chatten/messages";
import { nameContact } from "./rooms.ts";

/** Where people look for files from programs. */
const DOWNLOAD_DIRECTORY = "Downloads";

/** The number of names that were taken before the search. */
const FIRST_ATTEMPT = 0;

/** The distance to the next name. */
const ONE_STEP = 1;

/** Only the owner may read the file. */
const PRIVATE_FILE_MODE = 0o600;

/** Finds the characters that systems do not like in the names of files. */
const TIME_SIGNS = /[:.]/gu;

/** The signs that mean something in a page. */
const PAGE_SIGNS: ReadonlyMap<string, string> = new Map([
  ["&", "&amp;"],
  ["<", "&lt;"],
  [">", "&gt;"],
  ['"', "&quot;"],
]);

/** Finds these signs. */
const PAGE_SIGN_PATTERN = /[&<>"]/gu;

/** The look of a page. */
const PAGE_STYLE = "body{font:15px/1.5 system-ui,sans-serif;margin:40px auto;max-width:720px;padding:0 20px}p{margin:4px 0;white-space:pre-wrap}b{color:#1d4fd0}b.own{color:#c9252d}time{color:#667;font-size:12px}";

/** One line of the file. */
interface FileLine {

  /** Who wrote it. */
  readonly writerName: string;

  /** When it was written. */
  readonly time: string;

  /** The words. */
  readonly text: string;

  /** Whether the owner of the file wrote it. */
  readonly isOwn: boolean;
}

/**
 * Describes one message.
 *
 * @param storedMessage The message.
 * @param ownName The owner of the file.
 * @param buddyName The buddy.
 * @returns The line.
 */
function describeLine(storedMessage: StoredMessage, ownName: string, buddyName: string): FileLine {

  // The clock of this computer decides about the time.
  return { writerName: storedMessage.isOwn ? ownName : storedMessage.writerName || buddyName, time: new Date(storedMessage.message.sentAt).toLocaleString(), text: describeMessage(storedMessage.message), isOwn: storedMessage.isOwn };
}

/**
 * Describes all messages of a chat.
 *
 * @param ownName The owner of the file.
 * @param contact The buddy.
 * @returns The lines in order.
 */
function describeLines(ownName: string, contact: StoredContact): readonly FileLine[] {

  // Reactions have no words of their own.
  return contact.messages.flatMap((storedMessage) => (storedMessage.message.kind === "reaction" ? [] : [describeLine(storedMessage, ownName, nameContact(contact))]));
}

/**
 * Makes a text safe for a page.
 *
 * @param text The text as somebody typed it.
 * @returns The same text without markup.
 */
function escapeText(text: string): string {

  // Nobody can put a script into the file of somebody else.
  return text.replaceAll(PAGE_SIGN_PATTERN, (sign) => PAGE_SIGNS.get(sign) ?? sign);
}

/**
 * Writes the lines as plain text.
 *
 * @param lines The lines.
 * @returns The text.
 */
function writeTextLines(lines: readonly FileLine[]): string {

  // One message for each line.
  return lines.map((line) => `${line.writerName} (${line.time}): ${line.text}\n`).join("");
}

/**
 * Writes the lines as parts of a page.
 *
 * @param lines The lines.
 * @returns The markup.
 */
function writePageLines(lines: readonly FileLine[]): string {

  // One paragraph for each message.
  return lines.map((line) => `<p><b${line.isOwn ? ' class="own"' : ""}>${escapeText(line.writerName)}</b> <time>${escapeText(line.time)}</time> ${escapeText(line.text)}</p>\n`).join("");
}

/**
 * Creates the content of the file.
 *
 * @param ownName The owner of the file.
 * @param contact The buddy.
 * @param format The kind of file.
 * @returns The content.
 */
export function createChatText(ownName: string, contact: StoredContact, format: SaveChatCommand["format"]): string {

  // Both kinds have the same lines.
  const lines = describeLines(ownName, contact);

  // Names have no signs that mean something, but nobody has to rely on that.
  const title = escapeText(`${ownName} and ${nameContact(contact)}`);

  // A page needs a frame around the lines.
  return format === "text" ? writeTextLines(lines) : `<!doctype html>\n<meta charset="utf-8">\n<title>${title}</title>\n<style>${PAGE_STYLE}</style>\n<h1>${title}</h1>\n${writePageLines(lines)}`;
}

/**
 * Finds the directory for files from programs.
 *
 * @returns The path.
 */
function findDownloads(): string {

  // Most systems have this directory.
  const downloadPath = join(homedir(), DOWNLOAD_DIRECTORY);

  // Everybody has a home.
  return existsSync(downloadPath) ? downloadPath : homedir();
}

/**
 * Finds a name that no other file has.
 *
 * @param directoryPath The directory.
 * @param fileName The wanted name, which is safe.
 * @param attempt The number of names that were taken.
 * @returns The path of the new file.
 */
function findFreePath(directoryPath: string, fileName: string, attempt: number): string {

  // Take the name apart, because the end tells what kind of file it is.
  const { name, ext } = parse(fileName);

  // The first attempt has no number.
  const filePath = join(directoryPath, attempt === FIRST_ATTEMPT ? fileName : `${name} (${attempt})${ext}`);

  // Never replace a file of the person.
  return existsSync(filePath) ? findFreePath(directoryPath, fileName, attempt + ONE_STEP) : filePath;
}

/**
 * Writes a photo or a file from a chat into the downloads.
 *
 * @param fileName The name, which is safe.
 * @param fileBytes The bytes.
 * @returns The path of the file.
 */
export function writeReceivedFile(fileName: string, fileBytes: Uint8Array): string {

  // Look for a free name.
  const filePath = findFreePath(findDownloads(), fileName, FIRST_ATTEMPT);

  // The file is never opened by Chatten.
  writeFileSync(filePath, fileBytes, { mode: PRIVATE_FILE_MODE });

  // The person wants to find it.
  return filePath;
}

/**
 * Writes a chat into a file.
 *
 * @param ownName The owner of the file.
 * @param contact The buddy.
 * @param format The kind of file.
 * @returns The path of the file.
 */
export function writeChatFile(ownName: string, contact: StoredContact, format: SaveChatCommand["format"]): string {

  // The time makes the name unique.
  const fileName = `Chatten ${cleanFileName(nameContact(contact))} ${new Date().toISOString().replaceAll(TIME_SIGNS, "-")}.${format === "text" ? "txt" : "html"}`;

  // Choose the directory.
  const filePath = join(findDownloads(), fileName);

  // Write everything at once.
  writeFileSync(filePath, createChatText(ownName, contact, format), { mode: PRIVATE_FILE_MODE });

  // The person wants to find it.
  return filePath;
}
