/**
 * The instant message window.
 */

// The controls, the drawings and the state.
import type { ArchiveState, BuddyView, DeskEvent, DeskSnapshot, MessageView } from "@chatten/desk-protocol";
import { describeMessage, type FileFacts, MAXIMUM_TEXT_LENGTH, splitLongText, type TextStyle } from "@chatten/messages";
import { ABSENT, createPresent, type Optional, readElement } from "@incordex/primitives";
import { askFirst, showMessageBox, showToast } from "../components/boxes.ts";
import { createPictureButton, createTextButton } from "../components/controls.ts";
import { ADD_DRAWING, BLOCK_DRAWING, INFO_DRAWING, PHOTO_DRAWING, ROOM_DRAWING, SEND_DRAWING, WARN_DRAWING } from "../components/drawings.ts";
import { createEmojiPicker, createEmojiRow, readRecentEmoji, rememberEmoji } from "../components/emoji-picker.ts";
import { createBuddyPortrait, describeRoom } from "../components/buddy-line.ts";
import { carriesFiles, FileOffer, hidesFiles, listChosenFiles, listTransferredFiles } from "../components/file-offer.ts";
import { createCheckEntry, createEntry, type MenuEntry, separateEntry } from "../components/menu-list.ts";
import { createMenuBar } from "../components/menu-bar.ts";
import { closePopover, openPopover } from "../components/popover.ts";
import { describeSaving, type SavingHelp, type SavingStatus } from "../components/saving-status.ts";
import { createSearchBar, type SearchBar } from "../components/search-bar.ts";
import { createSmiley, SMILEY_SIGNS } from "../components/smileys.ts";
import { applyTextStyle, createColorFields, createColorReference, keepStyle, readKeptStyle } from "../components/text-style.ts";
import { type ChatMember, STATE_HINTS, Transcript, type TranscriptActions } from "../components/transcript.ts";
import { createWallpaperFields } from "../components/wallpaper-fields.ts";
import { askLeaving } from "./room-window.ts";
import { createWindowFrame, type WindowFrame } from "../components/window-frame.ts";
import { clearTimers } from "../foundation/element-lists.ts";
import { createButton, createDrawing, createElement } from "../foundation/elements.ts";
import { nameBuddy } from "../foundation/buddy-names.ts";
import type { PreparedFile } from "../foundation/file-reader.ts";
import { PRESENT_LOCALE, translate } from "../foundation/language.ts";
import { describeLastSeen } from "../foundation/times.ts";
import { findWallpaper, isSwitchedOn } from "../foundation/preferences.ts";
import { SIGN_LIFETIME_IN_MILLISECONDS, TypingNotifier } from "../foundation/typing-notifier.ts";
import { findBuddy, type OpenWindow, type WindowContext } from "../foundation/window-context.ts";

/** Nothing is selected or written. */
const NO_TEXT = "";

/** The number of elements in an empty list. */
const NOTHING = 0;

/** The distance between two neighbouring messages. */
const ONE_POSITION = 1;

/** The unfinished message is kept after this pause. */
const DRAFT_PAUSE_IN_MILLISECONDS = 500;

/** So many emoji are offered at once for a reaction. */
const QUICK_REACTION_COUNT = 6;

/** The counter appears when this many characters are typed. */
const COUNTER_START = 900;

/** Nobody types more than this. */
const LONGEST_TEXT = 16_384;

/** The dots behind the sign that somebody types. */
const TYPING_DOTS: readonly string[] = ["first", "second", "third"];

/** Marks the messages while a file hovers over them. */
const DROP_CLASS = "is-drop-place";

/** The switches for the look of a message. */
type StyleSwitch = "isBold" | "isItalic" | "isUnderlined";

/**
 * Copies a text.
 *
 * @param text The text.
 * @returns Nothing.
 */
function copyText(text: string): void {

  // Tell the person how it went.
  navigator.clipboard
    .writeText(text)
    .then(() => showToast(translate("Copied")))
    .catch(() => showToast(translate("The system does not allow copying. Please mark the text and use the keyboard.")));
}

/**
 * Draws the moving dots.
 *
 * @returns The dots.
 */
function createTypingDots(): readonly HTMLElement[] {

  // The style sheet moves them one after another.
  return TYPING_DOTS.map((dotName) => createElement("span", { className: "typing-dot", attributes: { "data-dot": dotName } }));
}

/**
 * Shows when a message was written and where it is saved.
 *
 * @param view The message.
 * @returns Nothing.
 */
function showMessageDetails(view: MessageView): void {

  // Only saved messages are in a block.
  const blockLines = view.state === "permanent" ? [translate("Incordex block: {height}", { height: String(view.blockHeight) })] : [];

  // The name helps when two people compare their messages.
  const lines = [translate("Written: {time}", { time: new Date(view.message.sentAt).toLocaleString(PRESENT_LOCALE) }), translate(STATE_HINTS[view.state]), ...blockLines, translate("Name of the message: {identifier}", { identifier: view.message.identifier })];

  // One line for each fact.
  showMessageBox(lines.join("\n"));
}

/**
 * Lists how the members of a chat room appear.
 *
 * @param buddy The buddy or the room.
 * @returns The names and the pictures by screen name. A buddy has none.
 */
function mapMembers(buddy: BuddyView): ReadonlyMap<string, ChatMember> {

  // People who have left stay beside their messages.
  return new Map(buddy.members.map((member) => [member.screenName, { name: member.shownName, pictureName: member.pictureName }]));
}

/** A chat that can stand alone in a window, or together with others behind tabs. */
export interface ChatPage extends OpenWindow {

  /** Does the last things before the chat closes. */
  readonly leave: () => void;

  /** Remembers the place, because another chat comes to the front. */
  readonly putAside: () => void;

  /** Goes on where the person was. */
  readonly takeBack: () => void;
}

/** Shows one chat. */
class ChatView implements ChatPage {

  /** The window. */
  private readonly context: WindowContext;

  /** The frame. */
  private readonly frame: WindowFrame;

  /** The line about the buddy. */
  private readonly buddyLine = createElement("div", { className: "buddy-line", identifier: "buddy-line", attributes: { role: "status" } });

  /** The name of the buddy. */
  private readonly nameLine = createElement("div", { className: "name-line", identifier: "name-line" });

  /** The place of the picture. */
  private readonly portraitPlace = createElement("div", { className: "portrait-place", identifier: "portrait-place" });

  /** Tells the buddy that the person types. */
  private readonly typingNotifier: TypingNotifier;

  /** Whether the buddy types right now. */
  private isBuddyTyping = false;

  /** The timer that ends a sign which is not repeated. */
  private readonly typingTimers = new Set<number>();

  /** The text field. */
  private readonly inputArea = createElement("textarea", {
    className: "message-input",
    identifier: "message-input",
    attributes: { name: "message-input", "aria-label": translate("Your message"), maxlength: String(LONGEST_TEXT) },
  });

  /** The line about Incordex. */
  private readonly statusLine = createElement("div", { className: "status-line", identifier: "status-line", attributes: { role: "status" } });

  /** What the status line shows, so that it is not drawn without need. */
  private shownStatus = NO_TEXT;

  /** The message that the next one answers. */
  private repliedView: Optional<MessageView> = ABSENT;

  /** The line above the text field while the person answers a message. */
  private readonly replyBar = createElement("div", { className: "reply-bar", identifier: "reply-bar" });

  /** The photo or the file that is not sent yet. */
  private readonly fileOffer = new FileOffer({
    askPrice: (byteLength) => this.context.sendCommand({ kind: "price-file", byteLength }),
    showPostage: () => this.context.openWindow({ view: "saving", screenName: NO_TEXT }),
    handleChange: () => this.inputArea.focus(),
  });

  /** The messages. */
  private readonly transcript: Transcript;

  /** Looks for words. */
  private readonly searchBar: SearchBar;

  /** The question whether the person wants to talk to a stranger. */
  private readonly requestBar = createElement("div", { className: "request-bar", identifier: "request-bar" });

  /** What is known about Incordex. */
  private archiveState: ArchiveState = "searching";

  /** The picture of the person at this computer. */
  private ownPictureName = NO_TEXT;

  /** Whether there are more messages in the past. */
  private hasEarlierMessages = false;

  /** The buttons below the text field. */
  private readonly toolbar = createElement("div", { className: "picture-row message-toolbar", identifier: "message-toolbar" });

  /** The look of the next message. */
  private style: TextStyle = readKeptStyle();

  /** Tells how long the unfinished message is. */
  private readonly lengthElement = createElement("div", { className: "length-line", identifier: "length-line", attributes: { role: "status" } });

  /** The timers that keep the unfinished message. */
  private readonly draftTimers = new Set<number>();

  /** Whether the unfinished message of the last time is in the field. */
  private isDraftShown = false;

  /** The buddy, once the state is known. */
  private buddy: Optional<BuddyView> = ABSENT;

  /** The name of the person at this computer. */
  private ownName = NO_TEXT;

  /** The messages that are shown. */
  private messages: readonly MessageView[] = [];

  /** The buttons that are shown, as text, so that they are not drawn without need. */
  private shownButtons = NO_TEXT;

  /**
   * Opens the window.
   *
   * @param context The window.
   * @param frame The place for the title and the content.
   */
  constructor(context: WindowContext, frame: WindowFrame) {

    // Keep the window.
    this.context = context;

    // Keep the frame.
    this.frame = frame;

    // Name the window.
    this.frame.changeTitle(translate("{name} - Instant Message", { name: context.screenName }));

    // Create the messages.
    this.transcript = new Transcript(this.createActions());

    // The search works on the messages.
    this.searchBar = createSearchBar({
      search: (query) => this.transcript.search(query),
      showResult: (resultNumber) => this.transcript.showResult(resultNumber),
      goToDay: (moment) => this.transcript.goToDay(moment),
    });

    // Most chats are with buddies.
    this.requestBar.hidden = true;

    // The buttons stay the same.
    this.requestBar.append(...this.createRequestControls());

    // Nobody answers anything at first.
    this.replyBar.hidden = true;

    // The buddy may see that the person types.
    this.typingNotifier = new TypingNotifier((isTyping) => context.sendCommand({ kind: "typing", screenName: context.screenName, isTyping }));

    // Every change of the text counts, also with the mouse.
    this.inputArea.addEventListener("input", () => this.noteTyping());

    // A closed window takes the sign back.
    addEventListener("pagehide", () => this.leave());

    // Every chat has a background of its own.
    this.transcript.showWallpaper(findWallpaper(context.screenName).read());

    // Photos and files can come from everywhere.
    this.acceptFiles();

    // The enter key sends.
    this.inputArea.addEventListener("keydown", (keyboardEvent) => this.handleKey(keyboardEvent));

    // Put everything into the window.
    this.frame.replaceContent([
      this.createMenu(),
      createElement("div", { className: "buddy-head", identifier: "buddy-head" }, [this.portraitPlace, createElement("div", { className: "head-words" }, [this.nameLine, this.buddyLine])]),
      this.requestBar,
      this.searchBar.element,
      this.transcript.element,
      this.createFormatBar(),
      this.replyBar,
      this.fileOffer.element,
      this.inputArea,
      this.lengthElement,
      this.toolbar,
      this.statusLine,
    ]);

    // Ask for the messages.
    context.sendCommand({ kind: "open-conversation", screenName: context.screenName });

    // The look of the last message comes back.
    applyTextStyle(this.inputArea, this.style);

    // The usual keys look for words.
    document.addEventListener("keydown", (keyboardEvent) => this.handleWindowKey(keyboardEvent));

    // Start to write at once.
    this.inputArea.focus();

    // Short messages need no counter.
    this.showLength();
  }

  /**
   * Receives an event of the desk.
   *
   * @param event The event.
   * @returns Nothing.
   */
  handleEvent(event: DeskEvent): void {

    // The state contains the buddy.
    if (event.kind === "snapshot") {

      // Show what has changed.
      this.showSnapshot(event.snapshot);
    }

    // Other chats have windows of their own.
    if (event.kind === "conversation" && event.screenName === this.context.screenName.toLowerCase()) {

      // Show the messages.
      this.showDraft(event.draft);

      // Remember the messages.
      this.messages = event.messages;

      // The past can be longer.
      this.hasEarlierMessages = event.hasEarlierMessages;

      // Show the lines.
      this.showChat();
    }

    // Somebody wrote into this window.
    if (event.kind === "message-arrived" && event.screenName === this.context.screenName.toLowerCase()) {

      // The message is what the buddy was typing.
      this.showTyping(false);

      // The person may look at another program.
      this.context.requestAttention();
    }

    // The buddy starts or stops to type.
    if (event.kind === "photo-loaded") {

      // The frame waits for it.
      this.transcript.showPhoto(event);
    }

    // The bar shows the price before anything is sent.
    if (event.kind === "file-priced") {

      // Only one file waits here.
      this.fileOffer.showPrice(event);
    }

    // The buddy writes, or has stopped.
    if (event.kind === "typing" && event.screenName === this.context.screenName.toLowerCase()) {

      // Show or hide the sign.
      this.showTyping(event.isTyping);
    }
  }

  /**
   * Shows a state.
   *
   * @param snapshot The state.
   * @returns Nothing.
   */
  private showSnapshot(snapshot: DeskSnapshot): void {

    // A chat without a person makes no sense.
    if (snapshot.phase === "signed-off") {

      // Close with the buddy list.
      this.context.closeWindow();
    }

    // The own name stands in front of own messages.
    this.ownName = snapshot.self.screenName;

    // So does the own picture.
    this.ownPictureName = snapshot.self.pictureName;

    // It explains why messages wait.
    this.archiveState = snapshot.archive.state;

    // Find the buddy.
    this.buddy = findBuddy(snapshot, this.context.screenName);

    // The buddy is known right after the window has opened.
    if (this.buddy.isPresent) {

      // Use the spelling of the buddy list.
      this.frame.changeTitle(translate(this.buddy.value.isRoom ? "{name} - Chat Room" : "{name} - Instant Message", { name: nameBuddy(this.buddy.value) }));

      // Describe the buddy.
      this.showBuddy(this.buddy.value);

      // Show the fitting buttons.
      this.showToolbar(this.buddy.value);
    }

    // The names may have changed.
    this.showChat();
  }

  /**
   * Shows the messages and how they are saved.
   *
   * @returns Nothing.
   */
  private showChat(): void {

    // Use the spelling of the buddy list.
    const [buddyName, buddyPictureName] = this.buddy.isPresent ? [nameBuddy(this.buddy.value), this.buddy.value.pictureName] : [this.context.screenName, NO_TEXT];

    // Draw what is different.
    this.transcript.showMessages(this.messages, { ownName: this.ownName, ownPictureName: this.ownPictureName, buddyName, buddyPictureName, members: this.buddy.isPresent ? mapMembers(this.buddy.value) : new Map() }, this.hasEarlierMessages);

    // New messages can contain the words of the search.
    this.searchBar.refresh();

    // The buddy is known right after the window has opened.
    if (this.buddy.isPresent) {

      // Say whether everything is saved.
      this.showStatus(describeSaving(this.messages, this.buddy.value, this.archiveState));
    }
  }

  /**
   * Shows how the chat is saved, and offers help.
   *
   * @param status The line.
   * @returns Nothing.
   */
  private showStatus(status: SavingStatus): void {

    // Drawing it again would lose the keyboard.
    if (status.text !== this.shownStatus) {

      // Remember the words.
      this.shownStatus = status.text;

      // Show the words with their button.
      this.statusLine.replaceChildren(document.createTextNode(status.text), ...this.createHelpButtons(status.help));
    }
  }

  /**
   * Creates the button that helps with waiting messages.
   *
   * @param help What helps.
   * @returns The button in a list, or an empty list.
   */
  private createHelpButtons(help: SavingHelp): readonly Node[] {

    // Every kind of help has its own window.
    switch (help) {
      case "none":
        return [];
      case "postage":
        return [createButton({ className: "link-button status-help", text: translate("Get Postage") }, () => this.context.openWindow({ view: "saving", screenName: NO_TEXT }))];
      case "key":
        return [createButton({ className: "link-button status-help", text: translate("Get Info") }, () => this.context.openWindow({ view: "buddy-info", screenName: this.context.screenName }))];
    }
  }

  /**
   * Lists what the messages can ask for.
   *
   * @returns The actions.
   */
  private createActions(): TranscriptActions {

    // Every action is about the same buddy.
    const { screenName } = this.context;

    // The desk does the work.
    return {
      openLink: (address) => this.context.sendCommand({ kind: "open-link", address }),
      listEntries: (view) => this.listMessageEntries(view),
      startReply: (view) => this.startReply(view),
      offerReactions: (view, anchor) => this.offerReactions(view, anchor),
      react: (view, emoji) => this.context.sendCommand({ kind: "react", screenName, reference: view.message.identifier, emoji }),
      showHistory: () => this.context.sendCommand({ kind: "show-history", screenName }),
      joinRoom: (identifier) => this.context.sendCommand({ kind: "join-room", screenName, identifier }),
      files: {
        loadPhoto: (identifier) => this.context.sendCommand({ kind: "load-photo", screenName, identifier }),
        saveFile: (identifier, facts) => this.saveFile(identifier, facts),
        areWelcome: () => this.buddy.isPresent && !this.buddy.value.isRequest,
      },
      noteReading: () => this.context.sendCommand({ kind: "mark-read", screenName, isBuddyTold: isSwitchedOn("readSigns") }),
    };
  }

  /**
   * Saves a file in the downloads.
   *
   * @param identifier The message with the file.
   * @param facts What the message says about the file.
   * @returns Nothing.
   */
  private saveFile(identifier: string, facts: FileFacts): void {

    // The command is the same in both cases.
    const save = (): void => this.context.sendCommand({ kind: "save-file", screenName: this.context.screenName, identifier });

    // A photo that is visible cannot do any harm.
    if (facts.isPhoto) {

      // Save it at once.
      save();
    } else {

      // Files can be programs.
      askFirst(translate("Save {name} in your downloads? Open it only if you trust {buddy}.", { name: facts.name, buddy: this.context.screenName }), translate("Save"), save);
    }
  }

  /**
   * Offers emoji for a message.
   *
   * @param view The message.
   * @param anchor The element beside which they appear.
   * @returns Nothing.
   */
  private offerReactions(view: MessageView, anchor: Element): void {

    /**
     * Sends the chosen emoji.
     *
     * @param emoji The emoji.
     * @returns Nothing.
     */
    const sendReaction = (emoji: string): void => {

      // The choice is made.
      closePopover();

      // Offer it first the next time.
      rememberEmoji(emoji);

      // Send it.
      this.context.sendCommand({ kind: "react", screenName: this.context.screenName, reference: view.message.identifier, emoji });
    };

    // Show the usual ones, and a way to all others.
    openPopover(anchor, translate("React"), [
      createElement("div", { className: "reaction-row" }, [
        ...createEmojiRow(readRecentEmoji().slice(NOTHING, QUICK_REACTION_COUNT), sendReaction),
        createButton({ className: "emoji-button", text: "…", hint: translate("All emoji") }, () => openPopover(anchor, translate("All emoji"), [createEmojiPicker(sendReaction)])),
      ]),
    ]);
  }

  /**
   * Creates the question about a stranger.
   *
   * @returns The words and the buttons.
   */
  private createRequestControls(): readonly Node[] {

    // Every answer is about the same person.
    const { screenName } = this.context;

    // Say what the stranger can see.
    return [
      createElement("span", { className: "request-text", text: translate("{name} is not on your list, and does not learn whether you read this. An answer accepts the chat.", { name: screenName }) }),
      createTextButton("accept-button", translate("Accept"), () => this.context.sendCommand({ kind: "accept-buddy", screenName })),
      createTextButton("refuse-button", translate("Block"), () => this.changeBlock(false)),
    ];
  }

  /**
   * Starts an answer to a message.
   *
   * @param view The message.
   * @returns Nothing.
   */
  private startReply(view: MessageView): void {

    // The next message belongs to it.
    this.repliedView = createPresent(view);

    // Show it above the text field.
    this.replyBar.replaceChildren(
      createElement("span", { className: "reply-text", text: this.transcript.quoteMessage(view.message.identifier) }),
      createButton({ className: "format-button", identifier: "cancel-reply", text: "✕", hint: translate("Do not reply") }, () => this.endReply()),
    );

    // Make room for it.
    this.replyBar.hidden = false;

    // Write the answer.
    this.inputArea.focus();
  }

  /**
   * Ends an answer.
   *
   * @returns Nothing.
   */
  private endReply(): void {

    // The next message is an ordinary one.
    this.repliedView = ABSENT;

    // The line is not needed any more.
    this.replyBar.hidden = true;

    // Go on writing.
    this.inputArea.focus();
  }

  /**
   * Reacts to keys that count everywhere in the window.
   *
   * @param keyboardEvent The key.
   * @returns Nothing.
   */
  private handleWindowKey(keyboardEvent: KeyboardEvent): void {

    // Another chat can be in front in the same window.
    if (!this.inputArea.isConnected) {

      // The key is not for this one.
      return;
    }

    // Boxes and menus have used the key already.
    if (keyboardEvent.key === "Escape" && !keyboardEvent.defaultPrevented) {

      // Go back one step.
      this.leaveStep();
    }

    // This key closes one page in every program.
    if ((keyboardEvent.ctrlKey || keyboardEvent.metaKey) && keyboardEvent.key.toLowerCase() === "w") {

      // The system would close more than that.
      keyboardEvent.preventDefault();

      // The unfinished message is kept.
      this.context.closeWindow();
    }

    // This key means "find" in every program.
    if ((keyboardEvent.ctrlKey || keyboardEvent.metaKey) && keyboardEvent.key.toLowerCase() === "f") {

      // The web view has a search of its own that finds buttons too.
      keyboardEvent.preventDefault();

      // Open the search.
      this.searchBar.open();
    }
  }

  /**
   * Ends an answer, or closes the chat when there is none.
   *
   * @returns Nothing.
   */
  private leaveStep(): void {

    // An answer is the smaller step.
    if (this.repliedView.isPresent) {

      // Write an ordinary message.
      this.endReply();
    } else {

      // The unfinished message is kept.
      this.context.closeWindow();
    }
  }

  /**
   * Offers backgrounds for this chat.
   *
   * @returns Nothing.
   */
  private offerWallpapers(): void {

    // Every chat has a setting of its own.
    const setting = findWallpaper(this.context.screenName);

    // Show how each of them looks.
    openPopover(this.portraitPlace, translate("Wallpaper"), [
      createWallpaperFields(setting.read(), (wallpaper) => {

        // The choice is made.
        closePopover();

        // Remember it.
        setting.change(wallpaper);

        // Show it.
        this.transcript.showWallpaper(wallpaper);
      }),
    ]);
  }

  /**
   * Shows the picture, the name and the presence of the buddy.
   *
   * @param buddy The buddy.
   * @returns Nothing.
   */
  private showBuddy(buddy: BuddyView): void {

    // The picture can change at any time.
    this.portraitPlace.replaceChildren(createBuddyPortrait(buddy, "head-portrait"));

    // Strangers wait for a decision.
    this.requestBar.hidden = !buddy.isRequest;

    // Show both names when there are two.
    this.nameLine.textContent = buddy.isRoom || buddy.nickname === NO_TEXT ? nameBuddy(buddy) : `${buddy.nickname} (${buddy.screenName})`;

    // Somebody who has left does not type any more.
    if (buddy.presence === "offline") {

      // Forget the sign.
      this.isBuddyTyping = false;
    }

    // The line has two meanings.
    if (this.isBuddyTyping) {

      // The dots move.
      this.buddyLine.replaceChildren(createElement("span", { className: "typing-sign", text: translate("{name} is typing", { name: buddy.screenName }) }, createTypingDots()));
    } else {

      // Describe the presence.
      this.buddyLine.textContent = this.describeBuddy(buddy);
    }

    // Long lines are cut off.
    this.buddyLine.title = this.isBuddyTyping ? NO_TEXT : this.describeBuddy(buddy);
  }

  /**
   * Shows or hides the sign that the buddy types.
   *
   * @param isTyping Whether the buddy types right now.
   * @returns Nothing.
   */
  private showTyping(isTyping: boolean): void {

    // Every sign starts a new time.
    this.stopTypingTimers();

    // The buddy could lose the connection while typing.
    if (isTyping) {

      // End the sign when it is not repeated.
      this.typingTimers.add(window.setTimeout(() => this.showTyping(false), SIGN_LIFETIME_IN_MILLISECONDS));
    }

    // A repeated sign must not start the dots again.
    if (this.buddy.isPresent && this.isBuddyTyping !== isTyping) {

      // Remember the sign.
      this.isBuddyTyping = isTyping;

      // Show it.
      this.showBuddy(this.buddy.value);
    }
  }

  /**
   * Stops the timers of earlier signs.
   *
   * @returns Nothing.
   */
  private stopTypingTimers(): void {

    // There is at most one.
    this.typingTimers.forEach((timer) => clearTimeout(timer));
  }

  /**
   * Describes the buddy above the messages.
   *
   * @param buddy The buddy.
   * @returns The line.
   */
  private describeBuddy(buddy: BuddyView): string {

    // A room is what its people are.
    if (buddy.isRoom) {

      // Name them.
      return describeRoom(buddy);
    }

    // The most important fact comes first.
    if (buddy.hasNewKey) {

      // Nothing is sent until the person has decided.
      return translate('A different key! Click "Get Info" to check it. Until then, your messages wait here.');
    }

    // Two people who meet for the first time need a moment.
    if (!buddy.hasKey && buddy.presence !== "offline") {

      // The long keys take several seconds right after signing on.
      return translate("Agreeing on keys with {name}. Your messages go out in a few seconds.", { name: nameBuddy(buddy) });
    }

    // Without keys, nothing can be sealed.
    if (!buddy.hasKey) {

      // The messages wait on this computer.
      return translate("You have not met online yet. Your messages wait here until you do.");
    }

    // Each kind of presence has its own words.
    switch (buddy.presence) {
      case "online":
        return translate("Online");
      case "away":
        return translate("Away: {text}", { text: buddy.awayText });
      case "offline":
        return buddy.isBlocked ? translate("Blocked") : [...(buddy.lastSeenAt > NOTHING ? [describeLastSeen(buddy.lastSeenAt)] : [translate("Offline")]), translate("Your messages will be waiting on Incordex.")].join(". ");
    }
  }

  /**
   * Shows the buttons that fit to the buddy.
   *
   * @param buddy The buddy.
   * @returns Nothing.
   */
  private showToolbar(buddy: BuddyView): void {

    // Describe the buttons.
    const nextButtons = [String(buddy.isBlocked), String(buddy.hasLeftRoom), buddy.groupName].join("/");

    // Drawing them again would lose the focus.
    if (nextButtons === this.shownButtons) {

      // Nothing has changed.
      return;
    }

    // Remember the buttons.
    this.shownButtons = nextButtons;

    // Every button acts on the same buddy.
    const { screenName } = this.context;

    // Nobody can write after leaving a room.
    this.inputArea.disabled = buddy.hasLeftRoom;

    // A room has fewer buttons.
    if (buddy.isRoom) {

      // Nobody can warn or block a whole room.
      this.toolbar.replaceChildren(...(buddy.hasLeftRoom ? [] : this.createRoomButtons(buddy)));

      // The other buttons are for people.
      return;
    }

    // Draw the buttons in the order of the original messenger.
    this.toolbar.replaceChildren(
      createPictureButton("warn-button", translate("Warn"), WARN_DRAWING, () => this.warnBuddy()),
      createPictureButton("block-button", buddy.isBlocked ? translate("Unblock") : translate("Block"), BLOCK_DRAWING, () => this.changeBlock(buddy.isBlocked)),
      createElement("span", { className: "toolbar-line" }),
      ...(buddy.groupName === NO_TEXT ? [createPictureButton("add-buddy-button", translate("Add Buddy"), ADD_DRAWING, () => this.context.openWindow({ view: "add-buddy", screenName }))] : []),
      createPictureButton("info-button", translate("Get Info"), INFO_DRAWING, () => this.context.openWindow({ view: "buddy-info", screenName })),
      createElement("span", { className: "toolbar-space" }),
      createPictureButton("send-button", translate("Send"), SEND_DRAWING, () => this.sendMessage()),
    );
  }

  /**
   * Creates the buttons of a chat room.
   *
   * @param room The room.
   * @returns The buttons.
   */
  private createRoomButtons(room: BuddyView): readonly HTMLElement[] {

    // The same buttons are in the menu.
    return [
      createPictureButton("people-button", translate("People"), ROOM_DRAWING, () => this.context.openWindow({ view: "room", screenName: room.screenName })),
      createPictureButton("leave-button", translate("Leave"), BLOCK_DRAWING, () => askLeaving(this.context, room)),
      createElement("span", { className: "toolbar-space" }),
      createPictureButton("send-button", translate("Send"), SEND_DRAWING, () => this.sendMessage()),
    ];
  }

  /**
   * Lists what one can do with the writer of a message.
   *
   * @param view The message.
   * @returns The lines of the menu.
   */
  private listWriterEntries(view: MessageView): readonly MenuEntry[] {

    // In a chat of two, every message leads to the buddy.
    const screenName = view.writerName === NO_TEXT ? this.context.screenName : view.writerName;

    // An own message in a room leads to nobody.
    if (this.buddy.isPresent && this.buddy.value.isRoom && view.isOwn) {

      // Leave the lines out.
      return [];
    }

    // A chat with only one of the members is a click away.
    return [
      separateEntry(createEntry(translate("Get Buddy Info"), () => this.context.openWindow({ view: "buddy-info", screenName }))),
      ...(view.writerName === NO_TEXT ? [] : [createEntry(translate("Send Instant Message"), () => this.context.openWindow({ view: "conversation", screenName }))]),
    ];
  }

  /**
   * Lists what one can do with a message.
   *
   * @param view The message.
   * @returns The lines of the menu.
   */
  private listMessageEntries(view: MessageView): readonly MenuEntry[] {

    // Marked text is more important than the whole message.
    const markedText = String(getSelection() ?? NO_TEXT);

    // Offer the marked text only when there is some.
    return [
      ...(markedText === NO_TEXT ? [] : [createEntry(translate("Copy Marked Text"), () => copyText(markedText))]),
      createEntry(translate("Reply"), () => this.startReply(view)),
      createEntry(translate("React..."), () => this.offerReactions(view, this.inputArea)),
      separateEntry(createEntry(translate("Copy Message"), () => copyText(describeMessage(view.message)))),
      createEntry(translate("Message Details..."), () => showMessageDetails(view)),
      ...this.listWriterEntries(view),
    ];
  }

  /**
   * Asks before the buddy is warned, because nobody can take a warning back.
   *
   * @returns Nothing.
   */
  private warnBuddy(): void {

    // Read the name.
    const { screenName } = this.context;

    // Everybody sees the level.
    askFirst(translate("Warn {name}? All buddies of {name} see the higher warning level, and nobody can take it back.", { name: screenName }), translate("Warn"), () =>
      this.context.sendCommand({ kind: "warn", screenName }),
    );
  }

  /**
   * Blocks the buddy or ends that, and offers the way back.
   *
   * @param isBlocked Whether the buddy is blocked now.
   * @returns Nothing.
   */
  private changeBlock(isBlocked: boolean): void {

    // Read the name.
    const { screenName } = this.context;

    // Do it at once.
    this.context.sendCommand({ kind: isBlocked ? "unblock" : "block", screenName });

    // A wrong click is easy to repair.
    showToast(isBlocked ? translate("{name} can write to you again.", { name: screenName }) : translate("You have blocked {name}.", { name: screenName }), translate("Undo"), () =>
      this.context.sendCommand({ kind: isBlocked ? "block" : "unblock", screenName }),
    );
  }

  /**
   * Shows a message that was not finished the last time.
   *
   * @param draft The words so far.
   * @returns Nothing.
   */
  private showDraft(draft: string): void {

    // Only a window that has just opened needs it.
    if (!this.isDraftShown) {

      // Later events repeat what this window has sent.
      this.isDraftShown = true;

      // The person can be faster than the desk.
      this.inputArea.value = this.inputArea.value === NO_TEXT ? draft : this.inputArea.value;

      // Long drafts need a counter.
      this.showLength();
    }
  }

  /**
   * Reacts to every change of the unfinished message.
   *
   * @returns Nothing.
   */
  private noteTyping(): void {

    // The buddy may see it.
    this.typingNotifier.noteText(this.inputArea.value);

    // Long texts become several messages.
    this.showLength();

    // Wait until the person pauses.
    clearTimers(this.draftTimers);

    // Keep the words.
    this.draftTimers.add(window.setTimeout(() => this.keepDraft(), DRAFT_PAUSE_IN_MILLISECONDS));
  }

  /**
   * Keeps the unfinished message.
   *
   * @returns Nothing.
   */
  private keepDraft(): void {

    // The timers have done their work.
    clearTimers(this.draftTimers);

    // The desk seals it like everything else.
    this.context.sendCommand({ kind: "keep-draft", screenName: this.context.screenName, text: this.inputArea.value });
  }

  /**
   * Does the last things before the window closes.
   *
   * @returns Nothing.
   */
  leave(): void {

    // The buddy does not have to wait for more words.
    this.typingNotifier.withdrawSign();

    // The last words may not be kept yet.
    if (this.draftTimers.size > NOTHING) {

      // Keep them.
      this.keepDraft();
    }
  }

  /**
   * Remembers the place, because another chat comes to the front.
   *
   * @returns Nothing.
   */
  putAside(): void {

    // The buddy does not have to wait for more words.
    this.typingNotifier.withdrawSign();

    // The messages know the place.
    this.transcript.putAside();
  }

  /**
   * Goes on where the person was.
   *
   * @returns Nothing.
   */
  takeBack(): void {

    // Show the same messages.
    this.transcript.takeBack();

    // Start to write at once.
    this.inputArea.focus();
  }

  /**
   * Shows how many messages a long text becomes.
   *
   * @returns Nothing.
   */
  private showLength(): void {

    // Read the text.
    const { length } = this.inputArea.value;

    // Most messages are short.
    this.lengthElement.hidden = length < COUNTER_START;

    // Count the parts.
    const partCount = splitLongText(this.inputArea.value).length;

    // Explain what happens.
    this.lengthElement.textContent =
      partCount > ONE_POSITION ? translate("Goes out as {count} messages", { count: String(partCount) }) : translate("{count} characters left in this message", { count: String(MAXIMUM_TEXT_LENGTH - length) });
  }

  /**
   * Creates the menu bar.
   *
   * @returns The bar.
   */
  private createMenu(): HTMLElement {

    // Every menu acts on the same buddy.
    const { screenName } = this.context;

    // The words are the ones that everybody remembers.
    return createMenuBar([
      {
        label: translate("File"),
        createEntries: () => [
          createEntry(translate("Save as Text..."), () => this.askSaving("text")),
          createEntry(translate("Save as Page..."), () => this.askSaving("page")),
          createEntry(translate("Print..."), () => print()),
          separateEntry(createEntry(translate("Close"), this.context.closeWindow)),
        ],
      },
      {
        label: translate("View"),
        createEntries: () => [
          createEntry(translate("Search..."), () => this.searchBar.open()),
          createCheckEntry(translate("Times"), this.transcript.hasTimes(), () => this.transcript.toggleTimes()),
          separateEntry(createEntry(translate("Wallpaper..."), () => this.offerWallpapers())),
        ],
      },
      {
        label: translate("People"),
        createEntries: () => this.buddy.isPresent && this.buddy.value.isRoom ? this.listRoomEntries(this.buddy.value) : [
          createEntry(translate("Get Buddy Info"), () => this.context.openWindow({ view: "buddy-info", screenName })),
          createEntry(translate("Add to Buddy List..."), () => this.context.openWindow({ view: "add-buddy", screenName })),
          createEntry(translate("Send Postage..."), () => this.context.openWindow({ view: "postage", screenName })),
        ],
      },
    ]);
  }

  /**
   * Lists what one can do with a chat room.
   *
   * @param room The room.
   * @returns The lines of the menu.
   */
  private listRoomEntries(room: BuddyView): readonly MenuEntry[] {

    // After leaving, there is nothing left to do.
    return room.hasLeftRoom
      ? []
      : [createEntry(translate("People in This Room..."), () => this.context.openWindow({ view: "room", screenName: room.screenName })), createEntry(translate("Leave Room..."), () => askLeaving(this.context, room))];
  }

  /**
   * Creates the bar for the look of the next message.
   *
   * @returns The bar.
   */
  private createFormatBar(): HTMLElement {

    // The letter shows the present color.
    const colorButton = createButton({ className: "format-button color-button", identifier: "color-button", text: "A", hint: translate("Text color"), attributes: { "aria-label": translate("Text color") } }, () =>
      openPopover(colorButton, translate("Text color"), [
        createColorFields(this.style.colorIndex, (colorIndex) => {

          // The choice is made.
          closePopover();

          // Change the next message.
          this.changeStyle({ colorIndex });

          // Show the color in the button.
          colorButton.style.color = createColorReference(colorIndex);
        }),
      ]),
    );

    // Start with the color of the last message.
    colorButton.style.color = createColorReference(this.style.colorIndex);

    // Two lists offer signs.
    const smileyButton = createButton({ className: "format-button", identifier: "smiley-button", hint: translate("Insert a smiley") }, () => openPopover(smileyButton, translate("Insert a smiley"), [this.createSmileyGrid()]), [createSmiley(readElement(SMILEY_SIGNS, NOTHING))]);

    // The second list is much longer.
    const emojiButton = createButton({ className: "format-button", identifier: "emoji-button", text: "🐱", hint: translate("Insert an emoji") }, () => openPopover(emojiButton, translate("Insert an emoji"), [createEmojiPicker((sign) => this.insertSign(sign))]));

    // The three switches come first.
    return createElement("div", { className: "format-bar", identifier: "format-bar" }, [
      colorButton,
      this.createStyleButton("isBold", "bold", "B", translate("Bold")),
      this.createStyleButton("isItalic", "italic", "I", translate("Italic")),
      this.createStyleButton("isUnderlined", "underlined", "U", translate("Underlined")),
      smileyButton,
      emojiButton,
      ...this.createFileControls(),
    ]);
  }

  /**
   * Creates the button for photos and files.
   *
   * @returns The button and its hidden field.
   */
  private createFileControls(): readonly HTMLElement[] {

    // The browser opens the window of the system.
    const fileField = createElement("input", { className: "hidden-field", identifier: "chat-file", attributes: { name: "chat-file", type: "file", "aria-label": translate("Photo or file"), tabindex: "-1" } });

    // Something was chosen.
    fileField.addEventListener("change", () => {

      // Show it with its price.
      this.fileOffer.offer(listChosenFiles(fileField));

      // The same file can be chosen again.
      fileField.value = NO_TEXT;
    });

    // The button looks like the others.
    return [createButton({ className: "format-button", identifier: "file-button", hint: translate("Send a photo or a file") }, () => fileField.click(), [createDrawing(PHOTO_DRAWING, "format-drawing")]), fileField];
  }

  /**
   * Lets people drop and paste photos and files.
   *
   * @returns Nothing.
   */
  private acceptFiles(): void {

    // A pasted photo is a file too.
    this.inputArea.addEventListener("paste", (clipboardEvent) => this.takeFiles(clipboardEvent));

    // Without this, the web view would open the file.
    document.addEventListener("dragover", (dragEvent) => {

      // Show that something can be dropped here.
      dragEvent.preventDefault();

      // Only files are welcome, and only in the chat that is visible.
      this.transcript.element.classList.toggle(DROP_CLASS, carriesFiles(dragEvent));
    });

    // The mouse has left the window.
    document.addEventListener("dragleave", () => this.transcript.element.classList.remove(DROP_CLASS));

    // Something was dropped.
    document.addEventListener("drop", (dragEvent) => {

      // The sign is not needed any more.
      this.transcript.element.classList.remove(DROP_CLASS);

      // Other tabs hear this too.
      if (this.inputArea.isConnected) {

        // Take the files.
        this.takeFiles(dragEvent);

        // Some systems keep them.
        if (hidesFiles(dragEvent)) {

          // There is another way.
          showToast(translate("This system does not hand over dropped files. Please use the button with the picture."));
        }
      }
    });
  }

  /**
   * Takes the files of something that was dropped or pasted.
   *
   * @param nativeEvent The event.
   * @returns Nothing.
   */
  private takeFiles(nativeEvent: ClipboardEvent | DragEvent): void {

    // A text has no files.
    const files = listTransferredFiles(nativeEvent);

    // Texts go their usual way.
    if (files.length > NOTHING) {

      // The web view must not open the file.
      nativeEvent.preventDefault();

      // Show the first one.
      this.fileOffer.offer(files);
    }
  }

  /**
   * Creates a switch for the look.
   *
   * @param styleSwitch What to switch.
   * @param styleName The name for the style sheet.
   * @param letter The letter on the button.
   * @param hint The explanation.
   * @returns The button.
   */
  private createStyleButton(styleSwitch: StyleSwitch, styleName: string, letter: string, hint: string): HTMLButtonElement {

    // The button stays down while the switch is on.
    const styleButton = createButton({ className: `format-button format-${styleName}`, identifier: `${styleName}-button`, text: letter, hint, attributes: { "aria-pressed": String(this.style[styleSwitch]) } }, () => {

      // Turn the switch.
      this.changeStyle({ [styleSwitch]: !this.style[styleSwitch] });

      // Show the switch.
      styleButton.setAttribute("aria-pressed", String(this.style[styleSwitch]));
    });

    // Return the finished switch.
    return styleButton;
  }

  /**
   * Draws the faces of the nineties.
   *
   * @returns The grid.
   */
  private createSmileyGrid(): HTMLElement {

    // A click writes the sign.
    return createElement(
      "div",
      { className: "smiley-grid" },
      SMILEY_SIGNS.map((sign) => createButton({ className: "smiley-button", hint: sign, attributes: { "data-sign": sign } }, () => this.insertSign(sign), [createSmiley(sign)])),
    );
  }

  /**
   * Writes a sign into the text field.
   *
   * @param sign The sign.
   * @returns Nothing.
   */
  private insertSign(sign: string): void {

    // The choice is made.
    closePopover();

    // Write at the position of the cursor.
    this.inputArea.setRangeText(sign, this.inputArea.selectionStart, this.inputArea.selectionEnd, "end");

    // Keep it like typed words.
    this.noteTyping();

    // Go on writing.
    this.inputArea.focus();
  }

  /**
   * Asks before a chat becomes a file, because the file is not sealed.
   *
   * @param format The kind of file.
   * @returns Nothing.
   */
  private askSaving(format: "text" | "page"): void {

    // The person has to know what changes.
    askFirst(translate("Save this chat as a file in your downloads? Everybody who can open the file can read it."), translate("Save"), () => this.context.sendCommand({ kind: "save-chat", screenName: this.context.screenName, format }));
  }

  /**
   * Changes the look of the next message.
   *
   * @param change The changed part.
   * @returns Nothing.
   */
  private changeStyle(change: Partial<TextStyle>): void {

    // Keep the rest.
    this.style = { ...this.style, ...change };

    // The next chat starts with it too.
    keepStyle(this.style);

    // Show the look while writing.
    applyTextStyle(this.inputArea, this.style);

    // Go on writing.
    this.inputArea.focus();
  }

  /**
   * Sends with the enter key.
   *
   * @param keyboardEvent The key.
   * @returns Nothing.
   */
  private handleKey(keyboardEvent: KeyboardEvent): void {

    // The shift key makes a new line, and some languages use the enter key while composing.
    if (keyboardEvent.key === "Enter" && !keyboardEvent.shiftKey && !keyboardEvent.isComposing) {

      // Do not write a line break.
      keyboardEvent.preventDefault();

      // Send.
      this.sendMessage();
    }
  }

  /**
   * Sends the parts of a text.
   *
   * @param texts The parts in order.
   * @returns Nothing.
   */
  private sendTexts(texts: readonly string[]): void {

    // Every part is a message of its own, and the first one can answer another message.
    texts.forEach((text, position) => this.context.sendCommand({ kind: "send-message", screenName: this.context.screenName, text, style: this.style, reference: position === NOTHING && this.repliedView.isPresent ? this.repliedView.value.message.identifier : NO_TEXT }));
  }

  /**
   * Sends a photo or a file.
   *
   * @param file The file.
   * @param texts The words. Everything that does not fit follows in messages of its own.
   * @returns Nothing.
   */
  private sendFile(file: PreparedFile, texts: readonly string[]): void {

    // Most photos come with a few words or none.
    const [caption = NO_TEXT, ...otherTexts] = texts;

    // The desk seals it.
    this.context.sendCommand({
      kind: "send-file",
      screenName: this.context.screenName,
      text: caption,
      style: this.style,
      reference: this.repliedView.isPresent ? this.repliedView.value.message.identifier : NO_TEXT,
      fileName: file.fileName,
      content: file.content,
    });

    // The answer is given.
    this.repliedView = ABSENT;

    // Send the rest.
    this.sendTexts(otherTexts);
  }

  /**
   * Sends the message.
   *
   * @returns Nothing.
   */
  private sendMessage(): void {

    // Long texts become several messages. Spaces alone say nothing.
    const texts = splitLongText(this.inputArea.value);

    // A photo or a file can wait above the words.
    const file = this.fileOffer.take();

    // The bar explains why a file cannot leave.
    if (this.fileOffer.hasFile()) {

      // Keep the words with it.
      return;
    }

    // Ignore an empty message.
    if (texts.length > NOTHING || file.isPresent) {

      // Seal, send and save.
      if (file.isPresent) {

        // The first words belong to the file.
        this.sendFile(file.value, texts);
      } else {

        // There are only words.
        this.sendTexts(texts);
      }

      // The answer is given.
      this.endReply();

      // The person has seen the news.
      this.transcript.forgetNewLine();

      // Make room for the next message.
      this.inputArea.value = NO_TEXT;

      // Nothing is left to keep.
      this.keepDraft();

      // The counter starts again.
      this.showLength();

      // The message ends the sign.
      this.typingNotifier.noteSending();
    }

    // Go on writing.
    this.inputArea.focus();
  }
}

/**
 * Creates a chat.
 *
 * @param context The window.
 * @param frame The place for the title and the content.
 * @returns The chat.
 */
export function createChatPage(context: WindowContext, frame: WindowFrame): ChatPage {

  // The object remembers the messages.
  return new ChatView(context, frame);
}

/**
 * Opens the window of a chat.
 *
 * @param context The window.
 * @returns The open window.
 */
export function openConversationWindow(context: WindowContext): OpenWindow {

  // The object remembers the messages.
  return createChatPage(context, createWindowFrame(context, false));
}
