/**
 * Frames. One line of IRC is short, so a longer whisper is cut into frames and put together again.
 */

// The encoding comes from an audited library.
import { readPatternGroups } from "@chatten/foundation";
import { base64 } from "@scure/base";
import { ABSENT, convertBytesToHexadecimal, createNumberRange, createPresent, findFirst, type Optional } from "@incordex/primitives";

/** Every frame starts with this word, so that other notices are left alone. */
const FRAME_MARK = "CHATTEN1";

/** The form of a frame: its kind, its transfer, its position, the number of frames, and its content. */
const FRAME_PATTERN = /^CHATTEN1 (?<kind>card|reply|sealed) (?<transfer>[0-9a-f]{8}) (?<position>\d{1,2}) (?<count>\d{1,2}) (?<content>[A-Za-z0-9+/=]+)$/u;

/** How many characters of content fit into a line beside the longest possible names. */
const FRAME_CONTENT_LENGTH = 320;

/** A longer whisper than this makes no sense. */
const MAXIMUM_FRAME_COUNT = 32;

/** The most unfinished transfers of one person. */
const MAXIMUM_OPEN_TRANSFERS = 8;

/** The smallest number of frames. */
const MINIMUM_FRAME_COUNT = 1;

/** Converts a position into the number of elements up to it. */
const POSITION_TO_COUNT = 1;

/** The start of a text. */
const FIRST_POSITION = 0;

/** How many random bytes name a transfer. */
const TRANSFER_NAME_BYTE_LENGTH = 4;

/** Stands for a missing part of a frame. */
const NO_TEXT = "";

/** Stands for a missing number of a frame. */
const NO_NUMBER = "0";

/** The kinds of frames: a key card that wants an answer, the answer, and everything that is sealed. */
export type FrameKind = "card" | "reply" | "sealed";

/** A complete whisper. */
export interface AssembledWhisper {

  /** What the bytes are. */
  readonly kind: FrameKind;

  /** The bytes. */
  readonly content: Uint8Array;
}

/** A whisper of which some frames are still missing. */
interface OpenTransfer {

  /** The person and the name of the transfer. */
  readonly transferKey: string;

  /** The person who sends the frames. */
  readonly senderName: string;

  /** The received pieces by position. */
  readonly pieces: Map<number, string>;
}

/**
 * Creates the name of a transfer.
 *
 * @returns Eight random hexadecimal digits.
 */
function createTransferName(): string {

  // Two transfers of one person at the same time hardly ever get the same name.
  return convertBytesToHexadecimal(crypto.getRandomValues(new Uint8Array(TRANSFER_NAME_BYTE_LENGTH)));
}

/**
 * Cuts encoded content into numbered frames.
 *
 * @param framePrefix The mark, the kind and the name of the transfer.
 * @param encodedContent The content as text.
 * @param frameCount The number of frames.
 * @returns The frames in order.
 */
function cutFrames(framePrefix: string, encodedContent: string, frameCount: number): readonly string[] {

  // Each frame starts where the frame before it ends.
  return createNumberRange(frameCount).map(
    (position) => `${framePrefix} ${position} ${frameCount} ${encodedContent.slice(position * FRAME_CONTENT_LENGTH, (position + POSITION_TO_COUNT) * FRAME_CONTENT_LENGTH)}`,
  );
}

/**
 * Cuts a whisper into frames.
 *
 * @param kind What the bytes are.
 * @param content The bytes.
 * @returns The frames in order. Each one fits into a line.
 */
export function createFrames(kind: FrameKind, content: Uint8Array): readonly string[] {

  // Lines can only carry text.
  const encodedContent = base64.encode(content);

  // Round the number of frames up.
  const frameCount = Math.ceil(encodedContent.length / FRAME_CONTENT_LENGTH);

  // The frames of one whisper share a name.
  const transferName = createTransferName();

  // Name the transfer and cut the content.
  return cutFrames(`${FRAME_MARK} ${kind} ${transferName}`, encodedContent, frameCount);
}

/**
 * Joins the pieces of a complete transfer.
 *
 * @param pieces The pieces by position.
 * @param frameCount The number of pieces.
 * @returns The encoded content.
 */
function joinPieces(pieces: ReadonlyMap<number, string>, frameCount: number): string {

  // The pieces can have arrived in any order.
  return createNumberRange(frameCount).map((position) => pieces.get(position) ?? NO_TEXT).join(NO_TEXT);
}

/**
 * Decodes the text of a transfer.
 *
 * @param kind What the bytes are.
 * @param encodedContent The text.
 * @returns The whisper, or an absent value when the text is broken.
 */
function decodeContent(kind: FrameKind, encodedContent: string): Optional<AssembledWhisper> {

  // The library reports broken text with an error.
  try {

    // Turn the text into bytes.
    return createPresent({ kind, content: base64.decode(encodedContent) });
  } catch {

    // Another program sent nonsense.
    return ABSENT;
  }
}

/** Puts frames together. */
export class FrameAssembler {

  /** The unfinished transfers, with the oldest first. */
  private openTransfers: readonly OpenTransfer[] = [];

  /**
   * Adds a frame.
   *
   * @param senderName The person who sent the frame.
   * @param text The text of the line.
   * @returns The whisper once all of its frames have arrived.
   */
  addFrame(senderName: string, text: string): Optional<AssembledWhisper> {

    // Take the frame apart. Other notices do not match.
    const { kind = NO_TEXT, transfer = NO_TEXT, position = NO_NUMBER, count = NO_NUMBER, content = NO_TEXT } = readPatternGroups(FRAME_PATTERN, text);

    // The pattern allows two digits, which is more than any whisper needs.
    const frameCount = Number(count);

    // Leave everything else alone.
    if (frameCount < MINIMUM_FRAME_COUNT || frameCount > MAXIMUM_FRAME_COUNT || Number(position) >= frameCount) {

      // This was not a frame.
      return ABSENT;
    }

    // Find the other frames of the same whisper.
    const openTransfer = this.findOrOpenTransfer(senderName, `${senderName}/${transfer}/${kind}/${count}`);

    // Keep the piece.
    openTransfer.pieces.set(Number(position), content);

    // Wait until every frame has arrived.
    if (openTransfer.pieces.size < frameCount) {

      // Something is missing.
      return ABSENT;
    }

    // The transfer is complete.
    this.closeTransfer(openTransfer);

    // The pattern allows only these kinds, so the cast is safe.
    return decodeContent(kind as FrameKind, joinPieces(openTransfer.pieces, frameCount));
  }

  /**
   * Finds a transfer, or starts a new one.
   *
   * @param senderName The person who sends the frames.
   * @param transferKey The person and the name of the transfer.
   * @returns The transfer.
   */
  private findOrOpenTransfer(senderName: string, transferKey: string): OpenTransfer {

    // Look for the other frames first.
    const knownTransfer = findFirst(this.openTransfers, (transfer) => transfer.transferKey === transferKey);

    // Go on with the known transfer.
    if (knownTransfer.isPresent) {

      // Return it.
      return knownTransfer.value;
    }

    // Start without pieces.
    const newTransfer: OpenTransfer = { transferKey, senderName, pieces: new Map() };

    // Somebody who never finishes loses the oldest transfer.
    this.openTransfers = [...this.dropSurplusTransfers(senderName), newTransfer];

    // Return the new transfer.
    return newTransfer;
  }

  /**
   * Makes room for one more transfer of a person.
   *
   * @param senderName The person.
   * @returns The transfers that stay.
   */
  private dropSurplusTransfers(senderName: string): readonly OpenTransfer[] {

    // List what the person has not finished, without the newest ones.
    const surplusTransfers = this.listTransfersOf(senderName).slice(FIRST_POSITION, -(MAXIMUM_OPEN_TRANSFERS - POSITION_TO_COUNT));

    // Keep everything else.
    return this.selectTransfersOutside(surplusTransfers);
  }

  /**
   * Selects the transfers that are not in a list.
   *
   * @param droppedTransfers The list.
   * @returns The transfers that stay.
   */
  private selectTransfersOutside(droppedTransfers: readonly OpenTransfer[]): readonly OpenTransfer[] {

    // Keep the order.
    return this.openTransfers.filter((transfer) => !droppedTransfers.includes(transfer));
  }

  /**
   * Lists the unfinished transfers of a person.
   *
   * @param senderName The person.
   * @returns The transfers, with the oldest first.
   */
  private listTransfersOf(senderName: string): readonly OpenTransfer[] {

    // Keep the order.
    return this.openTransfers.filter((transfer) => transfer.senderName === senderName);
  }

  /**
   * Removes a complete transfer.
   *
   * @param finishedTransfer The transfer.
   * @returns Nothing.
   */
  private closeTransfer(finishedTransfer: OpenTransfer): void {

    // Keep the others.
    this.openTransfers = this.selectTransfersOutside([finishedTransfer]);
  }
}
