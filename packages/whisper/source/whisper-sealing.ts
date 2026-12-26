/**
 * Seals whispers with the same keys as the pages on Incordex.
 */

// The keys of the chat and the content of whispers.
import type { KeyCard } from "@chatten/identity";
import { type ChatMessage, encodeRichMessage, readRichMessage } from "@chatten/messages";
import { type LaneKeys, openBox, sealBytes } from "@chatten/sealing";
import { ABSENT, createPresent, decodeCompletely, DecodingError, type Optional } from "@incordex/primitives";
import { decodeWhisper, encodeWhisper, type RoomMessageWhisper, type WhisperContent } from "./whisper-content.ts";

/** Separates whispers from pages. The key of the writer follows, so that nobody can send a whisper back to its writer. */
const WHISPER_PURPOSE = "chatten/whisper/";

/** Separates room messages in whispers from pages. The key of the writer follows here too. */
const ROOM_WHISPER_PURPOSE = "chatten/room-whisper/";

/**
 * Whispers grow in steps of this many bytes. The smallest box then fits into one line of IRC. That matters,
 * because servers let everybody send only about two lines in a second.
 */
const WHISPER_PADDING_STEP = 192;

/**
 * Seals a whisper.
 *
 * @param keys The keys of the chat.
 * @param writerCard The card of the writer.
 * @param content The whisper.
 * @returns The box.
 */
export function sealWhisper(keys: LaneKeys, writerCard: KeyCard, content: WhisperContent): Uint8Array {

  // Bind the box to its writer.
  return sealBytes(keys.contentKey, encodeWhisper(content), `${WHISPER_PURPOSE}${writerCard.agreementKey}`, WHISPER_PADDING_STEP);
}

/**
 * Decodes the content of an open box.
 *
 * @param content The readable bytes, or an absent value for a box that stayed closed.
 * @param decodeContent Reads the bytes. It throws when they make no sense.
 * @returns The content, or an absent value.
 */
function readOpenBox<Content>(content: Optional<Uint8Array>, decodeContent: (bytes: Uint8Array) => Content): Optional<Content> {

  // A closed box says nothing.
  if (!content.isPresent) {

    // Ignore it.
    return ABSENT;
  }

  // A newer program can say things that this one does not understand.
  try {

    // Read the content.
    return createPresent(decodeContent(content.value));
  } catch (failure) {

    // Every other error is a problem of this program.
    if (!(failure instanceof DecodingError)) {

      // Do not hide it.
      throw failure;
    }

    // Ignore the content.
    return ABSENT;
  }
}

/**
 * Opens a whisper.
 *
 * @param keys The keys of the chat.
 * @param writerCard The card of the writer.
 * @param box The box.
 * @returns The whisper, or an absent value when it was not written by this person for this chat.
 */
export function openWhisper(keys: LaneKeys, writerCard: KeyCard, box: Uint8Array): Optional<WhisperContent> {

  // Check the writer and decrypt.
  return readOpenBox(openBox(keys.contentKey, box, `${WHISPER_PURPOSE}${writerCard.agreementKey}`), decodeWhisper);
}

/**
 * Seals a message for everybody in a chat room. The keys of the room came with the invitation.
 *
 * @param roomKeys The keys of the room.
 * @param writerCard The card of the writer.
 * @param roomName The name of the room.
 * @param message The message.
 * @returns The whisper, which is the same for everybody in the room.
 */
export function sealRoomMessage(roomKeys: LaneKeys, writerCard: KeyCard, roomName: string, message: ChatMessage): RoomMessageWhisper {

  // Bind the box to its writer.
  return { kind: "room-message", roomName, box: sealBytes(roomKeys.contentKey, encodeRichMessage(message), `${ROOM_WHISPER_PURPOSE}${writerCard.agreementKey}`, WHISPER_PADDING_STEP) };
}

/**
 * Opens a message of a chat room.
 *
 * @param roomKeys The keys of the room.
 * @param writerCard The card of the writer.
 * @param whisper The whisper.
 * @returns The message, or an absent value when it was not written by this person for this room.
 */
export function openRoomMessage(roomKeys: LaneKeys, writerCard: KeyCard, whisper: RoomMessageWhisper): Optional<ChatMessage> {

  // Check the writer and decrypt.
  return readOpenBox(openBox(roomKeys.contentKey, whisper.box, `${ROOM_WHISPER_PURPOSE}${writerCard.agreementKey}`), (bytes) => decodeCompletely(bytes, readRichMessage));
}
