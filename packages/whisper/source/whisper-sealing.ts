/**
 * Seals whispers with the same keys as the pages on Incordex.
 */

// The keys of the chat and the content of whispers.
import type { KeyCard } from "@chatten/identity";
import { type LaneKeys, openBox, sealBytes } from "@chatten/sealing";
import { ABSENT, createPresent, DecodingError, type Optional } from "@incordex/primitives";
import { decodeWhisper, encodeWhisper, type WhisperContent } from "./whisper-content.ts";

/** Separates whispers from pages. The key of the writer follows, so that nobody can send a whisper back to its writer. */
const WHISPER_PURPOSE = "chatten/whisper/";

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
 * Opens a whisper.
 *
 * @param keys The keys of the chat.
 * @param writerCard The card of the writer.
 * @param box The box.
 * @returns The whisper, or an absent value when it was not written by this person for this chat.
 */
export function openWhisper(keys: LaneKeys, writerCard: KeyCard, box: Uint8Array): Optional<WhisperContent> {

  // Check the writer and decrypt.
  const openedBox = openBox(keys.contentKey, box, `${WHISPER_PURPOSE}${writerCard.agreementKey}`);

  // A closed box says nothing.
  if (!openedBox.isPresent) {

    // Ignore it.
    return ABSENT;
  }

  // A newer program can say things that this one does not understand.
  try {

    // Read the whisper.
    return createPresent(decodeWhisper(openedBox.value));
  } catch (failure) {

    // Every other error is a problem of this program.
    if (!(failure instanceof DecodingError)) {

      // Do not hide it.
      throw failure;
    }

    // Ignore the whisper.
    return ABSENT;
  }
}
