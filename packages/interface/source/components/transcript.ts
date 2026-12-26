/**
 * The messages of a chat: groups with pictures, days, new messages, answers, reactions, and signs for how far a message has come.
 */

// The protocol, the elements and the times.
import type { MessageState, MessageView, PhotoLoadedEvent, ReactionView } from "@chatten/desk-protocol";
import { describeMessage } from "@chatten/messages";
import { ABSENT, createPresent, findFirst, type Optional, readElement } from "@incordex/primitives";
import { removeElements, takeFirst } from "../foundation/element-lists.ts";
import { createButton, createElement } from "../foundation/elements.ts";
import { type KeyedEntry, KeyedList } from "../foundation/keyed-list.ts";
import { translate } from "../foundation/language.ts";
import { followPreferences, messageLayout, type Wallpaper } from "../foundation/preferences.ts";
import { describeDay, describeExactTime, describeTime, nameDay } from "../foundation/times.ts";
import { attachContextMenu } from "./context-menu.ts";
import { type FileActions, FileShelf } from "./file-message.ts";
import type { MenuEntry } from "./menu-list.ts";
import { createMessageText } from "./message-text.ts";
import { createPortrait } from "./portrait.ts";
import { createInvitation, describeIncident } from "./room-message.ts";
import { applyTextStyle } from "./text-style.ts";

/** How a member of a chat room appears. */
export interface ChatMember {

  /** The name. */
  readonly name: string;

  /** The picture, or an empty text. */
  readonly pictureName: string;
}

/** The people of a chat. */
export interface ChatPeople {

  /** The name of the person at this computer. */
  readonly ownName: string;

  /** The picture of the person at this computer. */
  readonly ownPictureName: string;

  /** The name of the buddy. */
  readonly buddyName: string;

  /** The picture of the buddy. */
  readonly buddyPictureName: string;

  /** Everybody else in a chat room, by screen name. */
  readonly members: ReadonlyMap<string, ChatMember>;
}

/** What the messages can ask for. */
export interface TranscriptActions {

  /** Opens an address in the browser. */
  readonly openLink: (address: string) => void;

  /** Lists what one can do with a message. */
  readonly listEntries: (view: MessageView) => readonly MenuEntry[];

  /** Starts an answer. */
  readonly startReply: (view: MessageView) => void;

  /** Offers emoji beside an element. */
  readonly offerReactions: (view: MessageView, anchor: Element) => void;

  /** Reacts to a message, or takes the reaction back with an empty text. */
  readonly react: (view: MessageView, emoji: string) => void;

  /** Asks for all messages of the past. */
  readonly showHistory: () => void;

  /** Accepts an invitation into a chat room. */
  readonly joinRoom: (identifier: string) => void;

  /** What photos and files can ask for. */
  readonly files: FileActions;

  /** The person has seen all messages. */
  readonly noteReading: () => void;
}

/** No text. */
const NO_TEXT = "";

/** The kinds of messages that this version can show. */
const KNOWN_KINDS: ReadonlySet<string> = new Set(["text", "file", "invitation"]);

/** The number of elements in an empty list. */
const NOTHING = 0;

/** The distance between two neighbouring messages. */
const ONE_POSITION = 1;

/** The list follows new messages when it is at most this far from the end, in pixels. */
const FOLLOWING_DISTANCE = 40;

/** Messages of one person that are closer together share a name and a picture. */
const GROUP_DISTANCE_IN_MILLISECONDS = 300_000;

/** An answer shows this many characters of the message before. */
const QUOTE_LENGTH = 120;

/** How long a message is marked after a jump. */
const MARK_LIFETIME_IN_MILLISECONDS = 1_800;

/** The class of a message with the words of the search. */
const FOUND_CLASS = "is-found";

/** The class of the message to which the person has jumped. */
const MARKED_CLASS = "is-marked";

/** Explains the small block beside each message. */
export const STATE_HINTS: Readonly<Record<MessageState, string>> = {
  waiting: "Not saved yet. It is waiting on this computer.",
  posted: "Being saved right now.",
  permanent: "Saved forever, and sealed for the people in this chat.",
};

/**
 * Leaves a line as it is.
 *
 * @returns Nothing.
 */
function keepLine(): void {

  // A day never changes.
}

/**
 * Changes the text of the first element, but only when it is another one.
 *
 * @param elements The elements.
 * @param text The text.
 * @returns Nothing.
 */
function showText(elements: Iterable<HTMLElement>, text: string): void {

  // Look for it.
  const element = takeFirst(elements);

  // The same text again would remove a mark of the mouse.
  if (element.isPresent && element.value.textContent !== text) {

    // Show the text.
    element.value.textContent = text;
  }
}

/**
 * Shows where a message is.
 *
 * @param line The line of the message.
 * @param view The message.
 * @returns Nothing.
 */
function showPlace(line: HTMLElement, view: MessageView): void {

  // Name the block of a permanent message.
  const stateHint = translate(STATE_HINTS[view.state]);

  // Each line has one sign.
  const placeElement = takeFirst(line.querySelectorAll<HTMLElement>(".place"));

  // Show the state.
  if (placeElement.isPresent) {

    // The style sheet draws it.
    placeElement.value.className = `place place-${view.state}`;

    // Explain it under the mouse.
    placeElement.value.title = stateHint;

    // Explain it to screen readers.
    placeElement.value.setAttribute("aria-label", stateHint);
  }
}

/**
 * Finds the newest message that has come a certain way.
 *
 * @param messages The messages.
 * @param receipt How far it has come.
 * @returns Its identifier, or an empty text.
 */
function findNewestReceipt(messages: readonly MessageView[], receipt: MessageView["receipt"]): string {

  // Look from the end.
  const newestView = findFirst(messages.toReversed(), (view) => view.receipt === receipt);

  // Perhaps nobody has received anything yet.
  return newestView.isPresent ? newestView.value.message.identifier : NO_TEXT;
}

/**
 * Selects the messages that the person has not seen.
 *
 * @param messages The messages.
 * @returns The unread messages in order.
 */
function selectUnread(messages: readonly MessageView[]): readonly MessageView[] {

  // The desk knows it.
  return messages.filter((view) => view.isUnread);
}

/**
 * Lists the identifiers of messages.
 *
 * @param messages The messages.
 * @returns The identifiers in order.
 */
function listIdentifiers(messages: readonly MessageView[]): readonly string[] {

  // Each message has its own.
  return messages.map((view) => view.message.identifier);
}

/**
 * Marks some lines, and removes the marks of all others.
 *
 * @param container The element around the lines.
 * @param identifiers The messages to mark.
 * @returns Nothing.
 */
function markLines(container: HTMLElement, identifiers: ReadonlySet<string>): void {

  // Each line knows its message.
  container.querySelectorAll<HTMLElement>(".message").forEach((line) => line.classList.toggle(FOUND_CLASS, identifiers.has(line.dataset["messageId"] ?? NO_TEXT)));
}

/**
 * Names reactions, so that they are drawn only when they change.
 *
 * @param reactions The reactions.
 * @returns The name.
 */
function nameReactions(reactions: readonly ReactionView[]): string {

  // The owner matters for the look.
  return reactions.map((reaction) => [reaction.emoji, String(reaction.isOwn), ...reaction.writerNames].join("/")).join(NO_TEXT);
}

/**
 * Describes how many people chose the same emoji.
 *
 * @param count The number of people.
 * @returns The number in a list, or an empty list for one person.
 */
function describeCount(count: number): readonly string[] {

  // One emoji alone stands for one person.
  return count > ONE_POSITION ? [String(count)] : [];
}

/** Shows the messages of one chat. */
export class Transcript {

  /** Everything together. */
  readonly element: HTMLElement;

  /** The lines, which can be scrolled. */
  private readonly lines = createElement("div", { className: "transcript", identifier: "transcript", attributes: { role: "log", "aria-label": translate("Messages"), tabindex: "0" } });

  /** Changes only the lines that are different. */
  private readonly lineList = new KeyedList(this.lines);

  /** Leads back to the newest message. */
  private readonly newestButton: HTMLButtonElement;

  /** What the messages can ask for. */
  private readonly actions: TranscriptActions;

  /** Shows photos and files. */
  private readonly fileShelf: FileShelf;

  /** The messages that are shown. */
  private messages: readonly MessageView[] = [];

  /** The people. */
  private people: ChatPeople = { ownName: NO_TEXT, ownPictureName: NO_TEXT, buddyName: NO_TEXT, buddyPictureName: NO_TEXT, members: new Map() };

  /** Whether there are more messages in the past. */
  private hasEarlierMessages = false;

  /** Whether messages were shown before. */
  private isFilled = false;

  /** The first message below the line "New messages", or an empty text. */
  private firstNewIdentifier = NO_TEXT;

  /** The words of the search in lower case, or an empty text. */
  private query = NO_TEXT;

  /** Where the person was before the chat was put aside, or an absent value at the end of the chat. */
  private leftPlace: Optional<number> = ABSENT;

  /** The message to which the person wants to go as soon as it is here. */
  private wantedMessage: Optional<(view: MessageView) => boolean> = ABSENT;

  /**
   * Creates an empty chat.
   *
   * @param actions What the messages can ask for.
   */
  constructor(actions: TranscriptActions) {

    // Keep the actions.
    this.actions = actions;

    // Photos and files have their own rules.
    this.fileShelf = new FileShelf(this.lines, actions.files);

    // The button floats above the lines.
    this.newestButton = createButton({ className: "newest-button", identifier: "newest-button" }, () => this.showNewest());

    // Nobody needs it at the end of the chat.
    this.newestButton.hidden = true;

    // Put both together.
    this.element = createElement("div", { className: "transcript-area", identifier: "transcript-area" }, [this.lines, this.newestButton]);

    // Setup can change the look at any time.
    followPreferences(() => this.lines.classList.toggle("is-grouped", messageLayout.read() === "grouped"));

    // Scrolling to the end means reading.
    this.lines.addEventListener("scroll", () => this.notePlace());

    // So does coming back to the window.
    addEventListener("focus", () => this.notePlace());
  }

  /**
   * Shows messages.
   *
   * @param messages The messages.
   * @param people The people.
   * @param hasEarlierMessages Whether there are more messages in the past.
   * @returns Nothing.
   */
  showMessages(messages: readonly MessageView[], people: ChatPeople, hasEarlierMessages: boolean): void {

    // People who read old messages stay where they are.
    const isFollowing = this.isAtEnd();

    // Find the first message that the person has not seen.
    const firstUnread = takeFirst(selectUnread(messages));

    // A chat that has just been opened shows where the news start, and so does one that nobody looks at.
    if (firstUnread.isPresent && this.firstNewIdentifier === NO_TEXT && !(this.isFilled && isFollowing && this.isWatched())) {

      // The line stays until the person answers.
      this.firstNewIdentifier = firstUnread.value.message.identifier;
    }

    // Remember everything for the next drawing.
    this.messages = messages;

    // The names can change.
    this.people = people;

    // The button at the top depends on it.
    this.hasEarlierMessages = hasEarlierMessages;

    // Draw the lines.
    this.drawLines();

    // Go where the person wants to be.
    this.choosePlace(isFollowing);

    // The first messages are special only once.
    this.isFilled ||= messages.length > NOTHING;

    // Perhaps everything is read now.
    this.notePlace();
  }

  /**
   * Receives a photo.
   *
   * @param event The answer of the desk.
   * @returns Nothing.
   */
  showPhoto(event: PhotoLoadedEvent): void {

    // The shelf finds the frame.
    this.fileShelf.showPhoto(event);
  }

  /**
   * Shows a background behind the messages.
   *
   * @param wallpaper The background.
   * @returns Nothing.
   */
  showWallpaper(wallpaper: Wallpaper): void {

    // The style sheet draws it.
    this.lines.dataset["wallpaper"] = wallpaper;
  }

  /**
   * Remembers the place, because the browser forgets it while another chat is shown.
   *
   * @returns Nothing.
   */
  putAside(): void {

    // The end moves with new messages.
    this.leftPlace = this.isAtEnd() ? ABSENT : createPresent(this.lines.scrollTop);
  }

  /**
   * Goes back to the place from before.
   *
   * @returns Nothing.
   */
  takeBack(): void {

    // Look for the line above new messages.
    const newLine = takeFirst(this.lines.querySelectorAll(".new-line"));

    // Somebody who was reading old messages goes on there.
    if (this.leftPlace.isPresent) {

      // Go to the same place.
      this.lines.scrollTop = this.leftPlace.value;
    } else if (newLine.isPresent) {

      // Start with the news.
      newLine.value.scrollIntoView({ block: "start" });
    } else {

      // Show the newest message.
      this.showNewest();
    }

    // Now the person sees the messages.
    this.notePlace();
  }

  /**
   * Tells whether the person looks at this chat.
   *
   * @returns True when the window has the keyboard and shows this chat.
   */
  private isWatched(): boolean {

    // Another chat can be in front in the same window.
    return document.hasFocus() && this.element.isConnected;
  }

  /**
   * Shows the newest message, for example after sending.
   *
   * @returns Nothing.
   */
  showNewest(): void {

    // Go to the end.
    this.lines.scrollTop = this.lines.scrollHeight;
  }

  /**
   * Forgets the line above new messages, because the person has answered.
   *
   * @returns Nothing.
   */
  forgetNewLine(): void {

    // The next drawing leaves it out.
    this.firstNewIdentifier = NO_TEXT;

    // An answer appears at the end.
    this.showNewest();
  }

  /**
   * Marks all messages with certain words.
   *
   * @param query The words, or an empty text.
   * @returns The number of messages.
   */
  search(query: string): number {

    // Capital letters make no difference.
    this.query = query.toLowerCase();

    // Mark the lines.
    this.markResults();

    // Count them.
    return this.selectResults().length;
  }

  /**
   * Goes to one of the found messages.
   *
   * @param position Its position in the list of results.
   * @returns Nothing.
   */
  showResult(position: number): void {

    // Show the message.
    this.goToMessage(readElement(this.selectResults(), position).message.identifier);
  }

  /**
   * Goes to the first message of a day or after it.
   *
   * @param moment The start of the day.
   * @returns Nothing.
   */
  goToDay(moment: number): void {

    // The day can be further in the past.
    this.goTo((view) => view.message.sentAt >= moment);
  }

  /**
   * Goes to a message.
   *
   * @param identifier The message.
   * @returns Nothing.
   */
  goToMessage(identifier: string): void {

    // The message can be further in the past.
    this.goTo((view) => view.message.identifier === identifier);
  }

  /**
   * Shows or hides the times.
   *
   * @returns Nothing.
   */
  toggleTimes(): void {

    // The style sheet hides them.
    this.lines.classList.toggle("without-times");
  }

  /**
   * Tells whether times are visible.
   *
   * @returns True at first.
   */
  hasTimes(): boolean {

    // The style sheet hides them.
    return !this.lines.classList.contains("without-times");
  }

  /**
   * Finds the words of a message to which another one refers.
   *
   * @param identifier The message.
   * @returns The start of its words.
   */
  quoteMessage(identifier: string): string {

    // Look for the message.
    const quotedView = findFirst(this.messages, (view) => view.message.identifier === identifier);

    // It can be older than everything here.
    return quotedView.isPresent
      ? `${this.nameWriter(quotedView.value)}: ${describeMessage(quotedView.value.message).slice(NOTHING, QUOTE_LENGTH)}`
      : translate("An earlier message");
  }

  /**
   * Finds the name of a writer.
   *
   * @param view The message.
   * @returns The name.
   */
  private nameWriter(view: MessageView): string {

    // Everybody has one name.
    return this.findWriter(view).name;
  }

  /**
   * Finds a member of a chat room.
   *
   * @param writerName The screen name.
   * @returns The name and the picture.
   */
  private findMember(writerName: string): ChatMember {

    // The desk may not have described the room yet.
    return this.people.members.get(writerName) ?? { name: writerName, pictureName: NO_TEXT };
  }

  /**
   * Finds out how the writer of a message appears.
   *
   * @param view The message.
   * @returns The name and the picture.
   */
  private findWriter(view: MessageView): ChatMember {

    // The person at this computer.
    if (view.isOwn) {

      // The names are the ones of the buddy list.
      return { name: this.people.ownName, pictureName: this.people.ownPictureName };
    }

    // In a chat of two, nobody else can write.
    return view.writerName === NO_TEXT ? { name: this.people.buddyName, pictureName: this.people.buddyPictureName } : this.findMember(view.writerName);
  }

  /**
   * Tells whether the newest message is visible.
   *
   * @returns True near the end.
   */
  private isAtEnd(): boolean {

    // A little distance does not matter.
    return this.lines.scrollHeight - this.lines.scrollTop - this.lines.clientHeight < FOLLOWING_DISTANCE;
  }

  /**
   * Goes to the right place after a drawing.
   *
   * @param isFollowing Whether the person was at the end before.
   * @returns Nothing.
   */
  private choosePlace(isFollowing: boolean): void {

    // A jump into the past waits for the messages.
    if (this.wantedMessage.isPresent) {

      // Try again.
      this.goTo(this.wantedMessage.value);

      // Do not go to the end.
      return;
    }

    // Look for the line above new messages.
    const newLine = takeFirst(this.lines.querySelectorAll(".new-line"));

    // A chat that has just been opened starts there.
    if (!this.isFilled && newLine.isPresent) {

      // Go to the line. The browser stops at the end by itself.
      newLine.value.scrollIntoView({ block: "start" });
    } else if (isFollowing) {

      // Show the newest message.
      this.showNewest();
    }
  }

  /**
   * Looks where the person is.
   *
   * @returns Nothing.
   */
  private notePlace(): void {

    // Count what the person has not seen.
    const unreadCount = selectUnread(this.messages).length;

    // Only the end shows the newest messages.
    const isAtEnd = this.isAtEnd();

    // The button is useful everywhere else.
    this.newestButton.hidden = isAtEnd;

    // Say how much is waiting there.
    this.newestButton.textContent = unreadCount > NOTHING ? translate("↓ {count} new", { count: String(unreadCount) }) : translate("↓ Newest");

    // Somebody in front of the window has read everything.
    if (isAtEnd && unreadCount > NOTHING && this.isWatched()) {

      // Tell the desk.
      this.actions.noteReading();
    }
  }

  /**
   * Goes to a message, and asks for older ones if necessary.
   *
   * @param isWanted Recognizes the message.
   * @returns Nothing.
   */
  private goTo(isWanted: (view: MessageView) => boolean): void {

    // Look for the message.
    const wantedView = findFirst(this.messages, isWanted);

    // The first message of the list can be too young, because older ones are not here.
    const isPastNeeded = this.hasEarlierMessages && (!wantedView.isPresent || wantedView.value === readElement(this.messages, NOTHING));

    // Wait for the past, or be done.
    this.wantedMessage = isPastNeeded ? { isPresent: true, value: isWanted } : ABSENT;

    // Older messages come from the desk.
    if (isPastNeeded) {

      // Ask for them.
      this.actions.showHistory();
    } else if (wantedView.isPresent) {

      // Show the message.
      this.markLine(wantedView.value.message.identifier);
    }
  }

  /**
   * Shows a line, and marks it for a moment.
   *
   * @param identifier The message.
   * @returns Nothing.
   */
  private markLine(identifier: string): void {

    // Look for the line.
    const line = takeFirst(this.lines.querySelectorAll(`[data-message-id="${identifier}"]`));

    // The message is here, so the line exists.
    if (line.isPresent) {

      // Bring it into the middle.
      line.value.scrollIntoView({ block: "center" });

      // Mark it.
      line.value.classList.add(MARKED_CLASS);

      // The mark fades.
      setTimeout(() => line.value.classList.remove(MARKED_CLASS), MARK_LIFETIME_IN_MILLISECONDS);
    }
  }

  /**
   * Draws all lines, and keeps the visible ones where they are.
   *
   * @returns Nothing.
   */
  private drawLines(): void {

    // Older messages push everything down.
    const firstLine = takeFirst(this.lines.querySelectorAll<HTMLElement>(".message"));

    // Measure one line before.
    const earlierTop = firstLine.isPresent ? firstLine.value.offsetTop : NOTHING;

    // Find the messages with a word below them.
    const readIdentifier = findNewestReceipt(this.messages, "read");

    // Reading includes the delivery.
    const deliveredIdentifier = findNewestReceipt(this.messages, "delivered");

    // Draw what is different.
    this.lineList.showEntries([...this.createHistoryLine(), ...this.createLines(readIdentifier, deliveredIdentifier)]);

    // Measure the same line again.
    const laterTop = firstLine.isPresent && firstLine.value.isConnected ? firstLine.value.offsetTop : earlierTop;

    // The line stays in front of the eyes.
    this.lines.scrollTop += laterTop - earlierTop;

    // New lines can contain the words too.
    this.markResults();
  }

  /**
   * Draws the button that shows older messages.
   *
   * @returns A list with the line, or an empty list.
   */
  private createHistoryLine(): readonly KeyedEntry[] {

    // Most chats are short.
    return this.hasEarlierMessages
      ? [{ key: "history", version: "history", createLine: () => createElement("div", { className: "day-line" }, [createButton({ className: "link-button", identifier: "history-button", text: translate("Show earlier messages") }, this.actions.showHistory)]), refreshLine: keepLine }]
      : [];
  }

  /**
   * Draws the lines of all messages.
   *
   * @param readIdentifier The newest message that the buddy has read.
   * @param deliveredIdentifier The newest message that has arrived.
   * @returns The lines.
   */
  private createLines(readIdentifier: string, deliveredIdentifier: string): readonly KeyedEntry[] {

    // Days and news get lines of their own.
    return this.messages.flatMap((view, position) => [
      ...this.createDayLine(view, position),
      ...this.createNewLine(view),
      this.describeLine(view, position, this.chooseReceiptWord(view.message.identifier, readIdentifier, deliveredIdentifier)),
    ]);
  }

  /**
   * Finds the word below a message.
   *
   * @param identifier The message.
   * @param readIdentifier The newest message that the buddy has read.
   * @param deliveredIdentifier The newest message that has arrived.
   * @returns The word, or an empty text.
   */
  private chooseReceiptWord(identifier: string, readIdentifier: string, deliveredIdentifier: string): string {

    // Reading is the better news.
    if (identifier === readIdentifier) {

      // Tell it.
      return translate("Read");
    }

    // Most messages have no word.
    return identifier === deliveredIdentifier ? translate("Delivered") : NO_TEXT;
  }

  /**
   * Draws the line above the first message of a day.
   *
   * @param view The message.
   * @param position The position of the message.
   * @returns A list with the line, or an empty list.
   */
  private createDayLine(view: MessageView, position: number): readonly KeyedEntry[] {

    // Name the day.
    const day = nameDay(view.message.sentAt);

    // Compare it with the message before.
    const isNewDay = position === NOTHING || nameDay(readElement(this.messages, position - ONE_POSITION).message.sentAt) !== day;

    // "Today" becomes "Yesterday" at midnight.
    const dayText = isNewDay ? describeDay(view.message.sentAt) : NO_TEXT;

    // Most messages need no line.
    return isNewDay ? [{ key: day, version: dayText, createLine: () => createElement("div", { className: "day-line", text: dayText, attributes: { "data-day": day } }), refreshLine: keepLine }] : [];
  }

  /**
   * Draws the line above new messages.
   *
   * @param view The message.
   * @returns A list with the line, or an empty list.
   */
  private createNewLine(view: MessageView): readonly KeyedEntry[] {

    // Only one message is the first new one.
    return view.message.identifier === this.firstNewIdentifier ? [{ key: "new", version: "new", createLine: () => createElement("div", { className: "new-line", text: translate("New messages") }), refreshLine: keepLine }] : [];
  }

  /**
   * Tells whether a message starts a group with a name and a picture.
   *
   * @param view The message.
   * @param position The position of the message.
   * @returns False right after another message of the same person.
   */
  private startsGroup(view: MessageView, position: number): boolean {

    // The first message always does.
    if (position === NOTHING || view.message.identifier === this.firstNewIdentifier) {

      // So does the first new one.
      return true;
    }

    // Read the message before.
    const earlierView = readElement(this.messages, position - ONE_POSITION);

    // A day has a line of its own.
    const isSameDay = nameDay(earlierView.message.sentAt) === nameDay(view.message.sentAt);

    // A pause starts a new group.
    return !isSameDay || earlierView.message.kind === "room" || earlierView.isOwn !== view.isOwn || earlierView.writerName !== view.writerName || view.message.sentAt - earlierView.message.sentAt > GROUP_DISTANCE_IN_MILLISECONDS;
  }

  /**
   * Describes a message for the list. Its signs change without a new line, so that marked text stays marked.
   *
   * @param view The message.
   * @param position The position of the message.
   * @param receiptWord What stands below the message.
   * @returns The line.
   */
  private describeLine(view: MessageView, position: number, receiptWord: string): KeyedEntry {

    // Use the spelling of the buddy list. Pictures can change.
    const { name: writerName, pictureName } = this.findWriter(view);

    // Nobody can answer to somebody who comes or leaves.
    if (view.message.kind === "room") {

      // One quiet sentence is enough.
      return this.describeIncidentLine(view, writerName);
    }

    // The first message of a group has a name.
    const isGroupStart = this.startsGroup(view, position);

    // An answer shows what it belongs to.
    const quote = view.message.reference === NO_TEXT ? NO_TEXT : this.quoteMessage(view.message.reference);

    // The words themselves never change.
    return {
      key: view.message.identifier,
      version: [writerName, isGroupStart ? pictureName : NO_TEXT, String(isGroupStart), quote].join("/"),
      createLine: () => this.createLine(view, writerName, isGroupStart ? [createPortrait(writerName, pictureName, "message-portrait")] : [], quote),
      refreshLine: (line) => {

        // Show the block.
        showPlace(line, view);

        // Show whether the buddy has read it.
        showText(line.querySelectorAll<HTMLElement>(".receipt"), receiptWord);

        // Show the reactions.
        this.showReactions(line, view);
      },
    };
  }

  /**
   * Describes a line about the room itself.
   *
   * @param view The message.
   * @param writerName The name of the writer.
   * @returns The line.
   */
  private describeIncidentLine(view: MessageView, writerName: string): KeyedEntry {

    // The names can change.
    const text = describeIncident(view, writerName);

    // The line looks like the name of a day.
    return { key: view.message.identifier, version: text, createLine: () => createElement("div", { className: "day-line", text, hint: describeExactTime(view.message.sentAt), attributes: { "data-message-id": view.message.identifier } }), refreshLine: keepLine };
  }

  /**
   * Draws a message.
   *
   * @param view The message.
   * @param writerName The name in front of the words.
   * @param portraits The picture in a list, or an empty list inside of a group.
   * @param quote The message before, or an empty text.
   * @returns The line.
   */
  private createLine(view: MessageView, writerName: string, portraits: readonly HTMLElement[], quote: string): HTMLElement {

    // The words have the look that the writer chose.
    const words = createElement("span", { className: "message-words" }, this.createWords(view));

    // Apply the look.
    applyTextStyle(words, view.message.style);

    // The exact time appears under the mouse.
    const exactTime = describeExactTime(view.message.sentAt);

    // The style sheet turns the same parts into groups or into classic lines.
    const line = createElement("div", { className: portraits.length > NOTHING ? "message group-start" : "message", attributes: { "data-message-id": view.message.identifier } }, [
      ...portraits,
      createElement("span", { className: "place", attributes: { role: "img" } }),
      createElement("span", { className: `message-heading ${view.isOwn ? "own-name" : "buddy-name"}`, text: writerName }, [
        createElement("time", { className: "message-time", text: describeTime(view.message.sentAt), hint: exactTime, attributes: { datetime: new Date(view.message.sentAt).toISOString() } }),
        createElement("span", { className: "name-colon", text: ": " }),
      ]),
      ...(quote === NO_TEXT ? [] : [createButton({ className: "quote", text: quote, hint: translate("Show this message") }, () => this.goToMessage(view.message.reference))]),
      words,
      this.createTools(view),
      createElement("div", { className: "reactions" }),
      createElement("div", { className: "receipt" }),
    ]);

    // The right mouse button offers what one can do with a message.
    attachContextMenu(line, () => this.actions.listEntries(view));

    // Return the finished line.
    return line;
  }

  /**
   * Draws the words of a message.
   *
   * @param view The message.
   * @returns The elements in order.
   */
  private createWords(view: MessageView): readonly Node[] {

    // A newer version can send things that this one does not know.
    const richContent = view.message.kind === "file" ? this.fileShelf.createContent(view) : createInvitation(view, this.actions.joinRoom);

    // The same counts for a file or an invitation with facts that make no sense.
    if (!KNOWN_KINDS.has(view.message.kind) || (view.message.kind !== "text" && richContent.length === NOTHING)) {

      // Say so instead of showing nothing.
      return [document.createTextNode(translate("This message needs a newer version of Chatten."))];
    }

    // Words can come with a photo.
    return [...richContent, ...createMessageText(view.message.text, this.actions.openLink)];
  }

  /**
   * Creates the small buttons that appear under the mouse. The menu of the message has the same for the keyboard.
   *
   * @param view The message.
   * @returns The buttons.
   */
  private createTools(view: MessageView): HTMLElement {

    // The button also says where the emoji appear.
    const reactButton = createButton({ className: "tool-button", text: "☺", hint: translate("React"), attributes: { tabindex: "-1", "data-tool": "react" } }, () => this.actions.offerReactions(view, reactButton));

    // Two buttons are enough.
    return createElement("span", { className: "message-tools" }, [reactButton, createButton({ className: "tool-button", text: "↩", hint: translate("Reply"), attributes: { tabindex: "-1", "data-tool": "reply" } }, () => this.actions.startReply(view))]);
  }

  /**
   * Shows the reactions below a message.
   *
   * @param line The line.
   * @param view The message.
   * @returns Nothing.
   */
  private showReactions(line: HTMLElement, view: MessageView): void {

    // Name them.
    const nextName = nameReactions(view.reactions);

    // Look for their place.
    const reactionPlace = takeFirst(line.querySelectorAll<HTMLElement>(".reactions"));

    // Drawing them again would lose the keyboard.
    if (reactionPlace.isPresent && (reactionPlace.value.dataset["reactions"] ?? NO_TEXT) !== nextName) {

      // Remember them.
      reactionPlace.value.dataset["reactions"] = nextName;

      // Remove the old ones.
      removeElements(reactionPlace.value.children);

      // Draw the new ones.
      reactionPlace.value.append(...this.createReactions(view));
    }
  }

  /**
   * Explains who reacted with an emoji.
   *
   * @param reaction The emoji.
   * @returns The lines under the mouse.
   */
  private explainReaction(reaction: ReactionView): string {

    // The names of the others come first.
    const otherLines = reaction.writerNames.length === NOTHING ? [] : [translate("Reaction of {name}", { name: this.nameWriters(reaction.writerNames).join(", ") })];

    // The own one can be taken back.
    return [...otherLines, ...(reaction.isOwn ? [translate("Your reaction. Click to take it back.")] : [])].join("\n");
  }

  /**
   * Finds the names of several writers.
   *
   * @param writerNames Their screen names. In a chat of two, the only name is empty.
   * @returns The names for people.
   */
  private nameWriters(writerNames: readonly string[]): readonly string[] {

    // The buddy list can have nicknames for them.
    return writerNames.map((writerName) => (writerName === NO_TEXT ? this.people.buddyName : this.findMember(writerName).name));
  }

  /**
   * Draws the reactions to a message.
   *
   * @param view The message.
   * @returns The buttons.
   */
  private createReactions(view: MessageView): readonly HTMLElement[] {

    // A click on the own reaction takes it back, and a click on the other one joins it.
    return view.reactions.map((reaction) =>
      createButton(
        {
          className: "reaction",
          text: [reaction.emoji, ...describeCount(reaction.writerNames.length + (reaction.isOwn ? ONE_POSITION : NOTHING))].join(" "),
          hint: this.explainReaction(reaction),
          attributes: { "aria-pressed": String(reaction.isOwn) },
        },
        () => this.actions.react(view, reaction.isOwn ? NO_TEXT : reaction.emoji),
      ),
    );
  }

  /**
   * Selects the messages with the words of the search.
   *
   * @returns The messages in order.
   */
  private selectResults(): readonly MessageView[] {

    // An empty search finds nothing.
    return this.messages.filter((view) => this.query !== NO_TEXT && view.message.text.toLowerCase().includes(this.query));
  }

  /**
   * Marks the lines with the words of the search.
   *
   * @returns Nothing.
   */
  private markResults(): void {

    // Read the results once.
    const foundIdentifiers = new Set(listIdentifiers(this.selectResults()));

    // Mark them, and remove old marks.
    markLines(this.lines, foundIdentifiers);
  }
}
