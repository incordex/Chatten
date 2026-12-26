/**
 * Pages. Messages that are written close together share one page, and a page is what Incordex keeps.
 */

// Pages use the shared binary format.
import { type BinaryReader, concatenateBytes, decodeCompletely, DecodingError, encodeList, encodeUnsigned32 } from "@incordex/primitives";
import { type ChatMessage, encodeChatMessage, encodeRichMessage, isOrdinaryMessage, readChatMessage, readRichMessage } from "./chat-message.ts";

/** Pages with ordinary messages only. Pages are permanent, so every version of Chatten must understand this one. */
const ORDINARY_PAGE_VERSION = 1;

/** Pages with replies, reactions and other special messages. */
const RICH_PAGE_VERSION = 2;

/** The most messages on one page. */
export const MAXIMUM_MESSAGES_PER_PAGE = 64;

/**
 * Writes a page.
 *
 * @param messages The messages in order.
 * @returns The readable page, which still has to be sealed.
 */
export function encodeMessagePage(messages: readonly ChatMessage[]): Uint8Array {

  // Older versions can still read ordinary pages.
  return messages.every(isOrdinaryMessage)
    ? concatenateBytes([encodeUnsigned32(ORDINARY_PAGE_VERSION), encodeList(messages, encodeChatMessage)])
    : concatenateBytes([encodeUnsigned32(RICH_PAGE_VERSION), encodeList(messages, encodeRichMessage)]);
}

/**
 * Reads the content of a page.
 *
 * @param reader The reader at the start of the page.
 * @returns The messages.
 */
function readMessagePage(reader: BinaryReader): readonly ChatMessage[] {

  // The version decides how to go on.
  const pageVersion = reader.readUnsigned32();

  // Each version has its own kind of messages.
  switch (pageVersion) {
    case ORDINARY_PAGE_VERSION:
      return reader.readList(readChatMessage);
    case RICH_PAGE_VERSION:
      return reader.readList(readRichMessage);
    default:

      // A newer program wrote this page.
      throw new DecodingError(`The page version ${pageVersion} is unknown.`);
  }
}

/**
 * Decodes a page.
 *
 * @param bytes The readable page.
 * @returns The messages in order. The function throws when the bytes make no sense.
 */
export function decodeMessagePage(bytes: Uint8Array): readonly ChatMessage[] {

  // The page must fill all bytes.
  return decodeCompletely(bytes, readMessagePage);
}
