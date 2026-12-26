/**
 * The instant message window.
 */

// The controls, the drawings and the state.
import type { BuddyView, DeskEvent, DeskSnapshot, MessageState, MessageView } from "@chatten/desk-protocol";
import { MAXIMUM_TEXT_LENGTH, PLAIN_STYLE, TEXT_COLORS, type TextStyle } from "@chatten/messages";
import { ABSENT, type Optional, readElement } from "@incordex/primitives";
import { createPictureButton } from "../components/controls.ts";
import { ADD_DRAWING, BLOCK_DRAWING, INFO_DRAWING, SEND_DRAWING, WARN_DRAWING } from "../components/drawings.ts";
import { createMenuBar } from "../components/menu-bar.ts";
import { createPortrait } from "../components/portrait.ts";
import { createSmiley, createTextWithSmileys, SMILEY_SIGNS } from "../components/smileys.ts";
import { createWindowFrame, type WindowFrame } from "../components/window-frame.ts";
import { createButton, createElement } from "../foundation/elements.ts";
import { SIGN_LIFETIME_IN_MILLISECONDS, TypingNotifier } from "../foundation/typing-notifier.ts";
import { findBuddy, type OpenWindow, type WindowContext } from "../foundation/window-context.ts";

/** Nothing is selected or written. */
const NO_TEXT = "";

/** The number of elements in an empty list. */
const NOTHING = 0;

/** The distance between two neighbouring messages. */
const ONE_POSITION = 1;

/** The window follows new messages when it is at most this far from the end, in pixels. */
const FOLLOWING_DISTANCE = 40;

/** Shows the time as in the original messenger. */
const TIME_FORMAT = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" });

/** Shows the day above its messages. */
const DAY_FORMAT = new Intl.DateTimeFormat("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" });

/** Explains the small block beside each message. */
const STATE_HINTS: Readonly<Record<MessageState, string>> = {
  waiting: "Sealed. Waiting for a place on Incordex.",
  posted: "Sealed. On its way into the next block.",
  permanent: "Sealed and saved forever",
};

/** The dots behind the sign that somebody types. */
const TYPING_DOTS: readonly string[] = ["first", "second", "third"];

/** The switches for the look of a message. */
type StyleSwitch = "isBold" | "isItalic" | "isUnderlined";

/**
 * Names a text color. The style sheet has a version of each color for both themes.
 *
 * @param colorIndex The position of the color in the list of colors.
 * @returns The color for a style.
 */
function createColorReference(colorIndex: number): string {

  // The numbers in the style sheet are the same.
  return `var(--text-color-${colorIndex})`;
}

/**
 * Applies the look of a message to an element.
 *
 * @param element The element.
 * @param style The look.
 * @returns Nothing.
 */
function applyStyle(element: HTMLElement, style: TextStyle): void {

  // Set the weight.
  element.style.fontWeight = style.isBold ? "bold" : "normal";

  // Set the slant.
  element.style.fontStyle = style.isItalic ? "italic" : "normal";

  // Set the line.
  element.style.textDecoration = style.isUnderlined ? "underline" : "none";

  // Set the color, which was checked when the message arrived.
  element.style.color = createColorReference(style.colorIndex);
}

/**
 * Names the day of a message.
 *
 * @param view The message.
 * @returns The day in words.
 */
function describeDay(view: MessageView): string {

  // Use the calendar of this computer.
  return DAY_FORMAT.format(view.message.sentAt);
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

/** Shows one chat. */
class ConversationWindow implements OpenWindow {

  /** The window. */
  private readonly context: WindowContext;

  /** The frame. */
  private readonly frame: WindowFrame;

  /** The messages. */
  private readonly transcript = createElement("div", { className: "transcript", identifier: "transcript", attributes: { role: "log", "aria-label": "Messages", tabindex: "0" } });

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
    attributes: { name: "message-input", "aria-label": "Your message", maxlength: String(MAXIMUM_TEXT_LENGTH) },
  });

  /** The line about Incordex. */
  private readonly statusLine = createElement("div", { className: "status-line", identifier: "status-line", attributes: { role: "status" } });

  /** The buttons below the text field. */
  private readonly toolbar = createElement("div", { className: "picture-row message-toolbar", identifier: "message-toolbar" });

  /** The list of faces. */
  private readonly smileyList = createElement("details", { className: "smiley-menu", identifier: "smiley-menu" });

  /** The look of the next message. */
  private style: TextStyle = PLAIN_STYLE;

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
   */
  constructor(context: WindowContext) {

    // Keep the window.
    this.context = context;

    // Draw the frame.
    this.frame = createWindowFrame(context, false);

    // Name the window.
    this.frame.changeTitle(`${context.screenName} - Instant Message`);

    // Fill the list of faces.
    this.smileyList.append(createElement("summary", { className: "format-button", hint: "Insert a smiley" }, [createSmiley(readElement(SMILEY_SIGNS, NOTHING))]), createElement("div", { className: "smiley-grid" }, this.createSmileyButtons()));

    // The buddy may see that the person types.
    this.typingNotifier = new TypingNotifier((isTyping) => context.sendCommand({ kind: "typing", screenName: context.screenName, isTyping }));

    // Every change of the text counts, also with the mouse.
    this.inputArea.addEventListener("input", () => this.typingNotifier.noteText(this.inputArea.value));

    // A closed window takes the sign back.
    addEventListener("pagehide", () => this.typingNotifier.withdrawSign());

    // The enter key sends.
    this.inputArea.addEventListener("keydown", (keyboardEvent) => this.handleKey(keyboardEvent));

    // Put everything into the window.
    this.frame.replaceContent([
      this.createMenu(),
      createElement("div", { className: "buddy-head", identifier: "buddy-head" }, [this.portraitPlace, createElement("div", { className: "head-words" }, [this.nameLine, this.buddyLine])]),
      this.transcript,
      this.createFormatBar(),
      this.inputArea,
      this.toolbar,
      this.statusLine,
    ]);

    // Ask for the messages.
    context.sendCommand({ kind: "open-conversation", screenName: context.screenName });

    // Start to write at once.
    this.inputArea.focus();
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
      this.showMessages(event.messages);
    }

    // Somebody wrote into this window.
    if (event.kind === "message-arrived" && event.screenName === this.context.screenName.toLowerCase()) {

      // The message is what the buddy was typing.
      this.showTyping(false);

      // The person may look at another program.
      this.context.requestAttention();
    }

    // The buddy starts or stops to type.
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

    // Find the buddy.
    this.buddy = findBuddy(snapshot, this.context.screenName);

    // The buddy is known right after the window has opened.
    if (this.buddy.isPresent) {

      // Use the spelling of the buddy list.
      this.frame.changeTitle(`${this.buddy.value.screenName} - Instant Message`);

      // Describe the buddy.
      this.showBuddy(this.buddy.value);

      // Show the fitting buttons.
      this.showToolbar(this.buddy.value);
    }

    // The names may have changed.
    this.drawTranscript();
  }

  /**
   * Shows the picture, the name and the presence of the buddy.
   *
   * @param buddy The buddy.
   * @returns Nothing.
   */
  private showBuddy(buddy: BuddyView): void {

    // The picture can change at any time.
    this.portraitPlace.replaceChildren(createPortrait(buddy.screenName, buddy.pictureName, "head-portrait"));

    // Show the name.
    this.nameLine.textContent = buddy.screenName;

    // Somebody who has left does not type any more.
    if (buddy.presence === "offline") {

      // Forget the sign.
      this.isBuddyTyping = false;
    }

    // The line has two meanings.
    if (this.isBuddyTyping) {

      // The dots move.
      this.buddyLine.replaceChildren(createElement("span", { className: "typing-sign", text: `${buddy.screenName} is typing` }, createTypingDots()));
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

    // The most important fact comes first.
    if (buddy.hasNewKey) {

      // Nothing is sent until the person has decided.
      return 'A different key! Click "Get Info" to check it. Until then, your messages wait here.';
    }

    // Without a key card, nothing can be sealed.
    if (!buddy.hasKey) {

      // The messages wait on this computer.
      return "You have not met online yet. Your messages wait here until you do.";
    }

    // Each kind of presence has its own words.
    switch (buddy.presence) {
      case "online":
        return "Online";
      case "away":
        return `Away: ${buddy.awayText}`;
      case "offline":
        return buddy.isBlocked ? "Blocked" : "Offline. Your messages will be waiting on Incordex.";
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
    const nextButtons = `${buddy.isBlocked}/${buddy.groupName}`;

    // Drawing them again would lose the focus.
    if (nextButtons === this.shownButtons) {

      // Nothing has changed.
      return;
    }

    // Remember the buttons.
    this.shownButtons = nextButtons;

    // Every button acts on the same buddy.
    const { screenName } = this.context;

    // Draw the buttons in the order of the original messenger.
    this.toolbar.replaceChildren(
      createPictureButton("warn-button", "Warn", WARN_DRAWING, () => this.context.sendCommand({ kind: "warn", screenName })),
      createPictureButton("block-button", buddy.isBlocked ? "Unblock" : "Block", BLOCK_DRAWING, () => this.context.sendCommand({ kind: buddy.isBlocked ? "unblock" : "block", screenName })),
      createElement("span", { className: "toolbar-line" }),
      ...(buddy.groupName === NO_TEXT ? [createPictureButton("add-buddy-button", "Add Buddy", ADD_DRAWING, () => this.context.openWindow({ view: "add-buddy", screenName }))] : []),
      createPictureButton("info-button", "Get Info", INFO_DRAWING, () => this.context.openWindow({ view: "buddy-info", screenName })),
      createElement("span", { className: "toolbar-space" }),
      createPictureButton("send-button", "Send", SEND_DRAWING, () => this.sendMessage()),
    );
  }

  /**
   * Shows messages.
   *
   * @param messages The messages.
   * @returns Nothing.
   */
  private showMessages(messages: readonly MessageView[]): void {

    // Keep them for the next drawing.
    this.messages = messages;

    // Draw them.
    this.drawTranscript();
  }

  /**
   * Draws all messages.
   *
   * @returns Nothing.
   */
  private drawTranscript(): void {

    // People who read old messages stay where they are.
    const isFollowing = this.transcript.scrollHeight - this.transcript.scrollTop - this.transcript.clientHeight < FOLLOWING_DISTANCE;

    // Draw everything, which is fast enough for this number of messages.
    this.transcript.replaceChildren(...this.createLines());

    // Show the newest message.
    if (isFollowing) {

      // Go to the end.
      this.transcript.scrollTop = this.transcript.scrollHeight;
    }

    // Describe the whole chat.
    this.statusLine.textContent = this.describeSaving();
  }

  /**
   * Describes how much of the chat is saved.
   *
   * @returns The line.
   */
  private describeSaving(): string {

    // Count the messages that nothing can remove any more.
    const permanentCount = this.countPermanentMessages();

    // An empty chat needs an explanation.
    return this.messages.length === NOTHING ? "Only the two of you can read this chat." : `Only the two of you can read this chat. ${permanentCount} of ${this.messages.length} messages saved forever.`;
  }

  /**
   * Counts the permanent messages.
   *
   * @returns The number of messages.
   */
  private countPermanentMessages(): number {

    // Each message knows its place.
    return this.messages.filter((view) => view.state === "permanent").length;
  }

  /**
   * Draws the lines of all messages.
   *
   * @returns The lines.
   */
  private createLines(): readonly HTMLElement[] {

    // A new day gets a line of its own.
    return this.messages.flatMap((view, position) => [...this.createDayLine(view, position), this.createLine(view)]);
  }

  /**
   * Draws the line above the first message of a day.
   *
   * @param view The message.
   * @param position The position of the message.
   * @returns A list with the line, or an empty list.
   */
  private createDayLine(view: MessageView, position: number): readonly HTMLElement[] {

    // Name the day.
    const day = describeDay(view);

    // Compare it with the message before.
    const isNewDay = position === NOTHING || describeDay(readElement(this.messages, position - ONE_POSITION)) !== day;

    // Most messages need no line.
    return isNewDay ? [createElement("div", { className: "day-line", text: day, attributes: { "data-day": day } })] : [];
  }

  /**
   * Draws one message.
   *
   * @param view The message.
   * @returns The line.
   */
  private createLine(view: MessageView): HTMLElement {

    // Use the spelling of the buddy list.
    const buddyName = this.buddy.isPresent ? this.buddy.value.screenName : this.context.screenName;

    // The words have the look that the writer chose.
    const words = createElement("span", { className: "message-words" }, createTextWithSmileys(view.message.text));

    // Apply the look.
    applyStyle(words, view.message.style);

    // Name the block of a permanent message.
    const stateHint = view.state === "permanent" ? `${STATE_HINTS.permanent} in Incordex block ${view.blockHeight}.` : STATE_HINTS[view.state];

    // The small block shows where the message is.
    return createElement("div", { className: "message", attributes: { "data-message-id": view.message.identifier } }, [
      createElement("span", { className: `place place-${view.state}`, hint: stateHint, attributes: { role: "img", "aria-label": stateHint } }),
      createElement("span", { className: view.isOwn ? "own-name" : "buddy-name", text: view.isOwn ? this.ownName : buddyName }, [
        createElement("span", { className: "message-time", text: ` (${TIME_FORMAT.format(view.message.sentAt)})` }),
        document.createTextNode(": "),
      ]),
      words,
    ]);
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
      { label: "File", entries: [{ label: "Close", handleClick: this.context.closeWindow }] },
      { label: "View", entries: [{ label: "Show or Hide Times", handleClick: () => this.toggleTimes() }] },
      {
        label: "People",
        entries: [
          { label: "Get Buddy Info", handleClick: () => this.context.openWindow({ view: "buddy-info", screenName }) },
          { label: "Add to Buddy List...", handleClick: () => this.context.openWindow({ view: "add-buddy", screenName }) },
          { label: "Send Postage...", handleClick: () => this.context.openWindow({ view: "postage", screenName }) },
        ],
      },
    ]);
  }

  /**
   * Shows or hides the times.
   *
   * @returns Nothing.
   */
  private toggleTimes(): void {

    // The style sheet hides them.
    this.transcript.classList.toggle("without-times");
  }

  /**
   * Creates the bar for the look of the next message.
   *
   * @returns The bar.
   */
  private createFormatBar(): HTMLElement {

    // The native control shows the colors in a list.
    const colorSelect = createElement("select", { className: "color-select", identifier: "color-select", hint: "Text color", attributes: { name: "color-select", "aria-label": "Text color" } }, this.createColorOptions());

    // Use the chosen color.
    colorSelect.addEventListener("change", () => {

      // Change the next message.
      this.changeStyle({ colorIndex: Number(colorSelect.value) });

      // Show the color in the control.
      colorSelect.style.color = createColorReference(this.style.colorIndex);
    });

    // The three switches come first.
    return createElement("div", { className: "format-bar", identifier: "format-bar" }, [
      colorSelect,
      this.createStyleButton("isBold", "B", "Bold"),
      this.createStyleButton("isItalic", "I", "Italic"),
      this.createStyleButton("isUnderlined", "U", "Underlined"),
      this.smileyList,
    ]);
  }

  /**
   * Creates the entries of the color list.
   *
   * @returns The entries.
   */
  private createColorOptions(): readonly HTMLElement[] {

    // Each entry has its own color.
    return TEXT_COLORS.map((_color, position) => createElement("option", { text: "■ A", attributes: { value: String(position), style: `color:${createColorReference(position)}` } }));
  }

  /**
   * Creates a switch for the look.
   *
   * @param styleSwitch What to switch.
   * @param letter The letter on the button.
   * @param hint The explanation.
   * @returns The button.
   */
  private createStyleButton(styleSwitch: StyleSwitch, letter: string, hint: string): HTMLButtonElement {

    // The button stays down while the switch is on.
    const styleButton = createButton({ className: `format-button format-${hint.toLowerCase()}`, identifier: `${hint.toLowerCase()}-button`, text: letter, hint, attributes: { "aria-pressed": "false" } }, () => {

      // Turn the switch.
      this.changeStyle({ [styleSwitch]: !this.style[styleSwitch] });

      // Show the switch.
      styleButton.setAttribute("aria-pressed", String(this.style[styleSwitch]));
    });

    // Return the finished switch.
    return styleButton;
  }

  /**
   * Creates a button for each face.
   *
   * @returns The buttons.
   */
  private createSmileyButtons(): readonly HTMLElement[] {

    // A click writes the sign.
    return SMILEY_SIGNS.map((sign) => createButton({ className: "smiley-button", hint: sign, attributes: { "data-sign": sign } }, () => this.insertSmiley(sign), [createSmiley(sign)]));
  }

  /**
   * Writes a sign into the text field.
   *
   * @param sign The sign.
   * @returns Nothing.
   */
  private insertSmiley(sign: string): void {

    // Write at the position of the cursor.
    this.inputArea.setRangeText(sign, this.inputArea.selectionStart, this.inputArea.selectionEnd, "end");

    // Close the list.
    this.smileyList.open = false;

    // Go on writing.
    this.inputArea.focus();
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

    // Show the look while writing.
    applyStyle(this.inputArea, this.style);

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
   * Sends the message.
   *
   * @returns Nothing.
   */
  private sendMessage(): void {

    // Spaces alone say nothing.
    const text = this.inputArea.value.trim();

    // Ignore an empty message.
    if (text !== NO_TEXT) {

      // Seal, send and save.
      this.context.sendCommand({ kind: "send-message", screenName: this.context.screenName, text, style: this.style });

      // Make room for the next message.
      this.inputArea.value = NO_TEXT;

      // The message ends the sign.
      this.typingNotifier.noteSending();
    }

    // Go on writing.
    this.inputArea.focus();
  }
}

/**
 * Opens the window of a chat.
 *
 * @param context The window.
 * @returns The open window.
 */
export function openConversationWindow(context: WindowContext): OpenWindow {

  // The object remembers the messages.
  return new ConversationWindow(context);
}
