/**
 * Pages. Messages that are written close together share one page, and a page is what Incordex keeps.
 */

// Pages use the shared binary format.
import { type BinaryReader, concatenateBytes, decodeCompletely, DecodingError, encodeList, encodeUnsigned32 } from "@incordex/primitives";
import { type ChatMessage, encodeChatMessage, readChatMessage } from "./chat-message.ts";

/** The version of the format. Pages are permanent, so later versions must still understand this one. */
const PAGE_VERSION = 1;

/** The most messages on one page. */
export const MAXIMUM_MESSAGES_PER_PAGE = 64;

/**
 * Writes a page.
 *
 * @param messages The messages in order.
 * @returns The readable page, which still has to be sealed.
 */
export function encodeMessagePage(messages: readonly ChatMessage[]): Uint8Array {

  // The version comes first.
  return concatenateBytes([encodeUnsigned32(PAGE_VERSION), encodeList(messages, encodeChatMessage)]);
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

  // Only one version exists so far.
  if (pageVersion !== PAGE_VERSION) {

    // A newer program wrote this page.
    throw new DecodingError(`The page version ${pageVersion} is unknown.`);
  }

  // Read the messages.
  return reader.readList(readChatMessage);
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
