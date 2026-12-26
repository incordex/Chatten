/**
 * Says in one calm line whether a chat is saved, and why something waits.
 */

// The state and the elements.
import type { ArchiveState, BuddyView, MessageView } from "@chatten/desk-protocol";
import { translate } from "../foundation/language.ts";

/** Where the person can do something about it. */
export type SavingHelp = "none" | "postage" | "key";

/** The line. */
export interface SavingStatus {

  /** The words. */
  readonly text: string;

  /** What helps. */
  readonly help: SavingHelp;
}

/** The number of messages when nothing waits. */
const NOTHING = 0;

/** One message has its own words. */
const ONE_MESSAGE = 1;

/** What a chat of two says when nothing waits. */
const PAIR_TEXTS = { saved: "Saved forever. Only the two of you can read this chat.", sealed: "Only the two of you can read this chat." } as const;

/** What a chat room says when nothing waits. */
const ROOM_TEXTS = { saved: "Saved forever. Only people who were invited can read this chat.", sealed: "Only people who were invited can read this chat." } as const;

/** What the person sees after leaving a room. */
const LEFT_TEXT = "You have left this chat room. Nothing new arrives here.";

/** Why messages wait, for each state of the connection to Incordex. */
const WAITING_REASONS: Readonly<Record<ArchiveState, string>> = {
  searching: "Not saved yet: {count}. Looking for Incordex.",
  unreachable: "Not saved yet: {count}. Incordex cannot be reached. Chatten tries again by itself.",
  "needs-postage": "Not saved yet: {count}. You need postage.",
  "building-cabinet": "Not saved yet: {count}. Your place on Incordex will be ready in a moment.",
  ready: "On the way to Incordex: {count}.",
};

/**
 * Selects the own messages that are not saved yet.
 *
 * @param messages The messages.
 * @returns The messages in order.
 */
function selectWaiting(messages: readonly MessageView[]): readonly MessageView[] {

  // The buddy saves the other ones.
  return messages.filter((view) => view.isOwn && view.state !== "permanent");
}

/**
 * Tells whether all messages are saved.
 *
 * @param messages The messages.
 * @returns True when nothing can remove any of them.
 */
function isEverythingSaved(messages: readonly MessageView[]): boolean {

  // Messages of the buddy count too.
  return messages.every((view) => view.state === "permanent");
}

/**
 * Describes the saving of a chat.
 *
 * @param messages The messages.
 * @param buddy The buddy.
 * @param archiveState The connection to Incordex.
 * @returns The line.
 */
export function describeSaving(messages: readonly MessageView[], buddy: BuddyView, archiveState: ArchiveState): SavingStatus {

  // Count what waits here.
  const waitingCount = selectWaiting(messages).length;

  // The number stands in most of the sentences.
  const values = { count: waitingCount === ONE_MESSAGE ? translate("1 message") : translate("{number} messages", { number: String(waitingCount) }), name: buddy.screenName };

  // Most of the time, nothing waits.
  if (waitingCount === NOTHING) {

    // Nothing new comes after leaving.
    if (buddy.hasLeftRoom) {

      // The messages stay readable.
      return { text: translate(LEFT_TEXT), help: "none" };
    }

    // The other person can still be waiting.
    const progress = messages.length > NOTHING && isEverythingSaved(messages) ? "saved" : "sealed";

    // Name who can read along.
    return { text: translate(buddy.isRoom ? ROOM_TEXTS[progress] : PAIR_TEXTS[progress]), help: "none" };
  }

  // The person has to decide about a new key first.
  if (buddy.hasNewKey) {

    // The card of the buddy has the buttons.
    return { text: translate("Not sent yet: {count}. Please check the new key of {name}.", values), help: "key" };
  }

  // Two people who meet for the first time need a moment.
  if (!buddy.hasKey && buddy.presence !== "offline") {

    // It happens by itself.
    return { text: translate("Not sent yet: {count}. It goes out as soon as you and {name} have agreed on keys.", values), help: "none" };
  }

  // Without a key, nothing can be sealed.
  if (!buddy.hasKey) {

    // It happens by itself.
    return { text: translate("Not sent yet: {count}. It goes out as soon as you and {name} are online together.", values), help: "none" };
  }

  // Everything else depends on Incordex.
  return { text: translate(WAITING_REASONS[archiveState], values), help: archiveState === "needs-postage" ? "postage" : "none" };
}
