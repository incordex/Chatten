/**
 * One window for all chats, with a tab for each of them.
 */

// The chats, the list of tabs and the frame.
import type { DeskEvent, DeskSnapshot } from "@chatten/desk-protocol";
import { ABSENT, createPresent, findFirst, type Optional, readElement } from "@incordex/primitives";
import { createWindowFrame, type WindowFrame } from "../components/window-frame.ts";
import { nameBuddy } from "../foundation/buddy-names.ts";
import { focusFirst } from "../foundation/element-lists.ts";
import { createButton, createElement } from "../foundation/elements.ts";
import { type KeyedEntry, KeyedList } from "../foundation/keyed-list.ts";
import { translate } from "../foundation/language.ts";
import { keepOpenChats, readOpenChats } from "../foundation/open-chats.ts";
import { findBuddy, type OpenWindow, type WindowContext } from "../foundation/window-context.ts";
import { type ChatPage, createChatPage } from "./conversation-window.ts";

/** Nobody, or no words. */
const NO_TEXT = "";

/** The number of elements in an empty list. */
const NOTHING = 0;

/** Moves to the next tab. */
const ONE_STEP = 1;

/** One chat with its tab. */
interface ChatTab {

  /** The buddy in lower case. */
  readonly screenName: string;

  /** The buddy as the person has typed the name. */
  readonly spelledName: string;

  /** The chat. */
  readonly page: ChatPage;

  /** The place of the chat in the window. */
  readonly element: HTMLElement;
}

/**
 * Tells screen readers whether a tab is open.
 *
 * @param tabElement The tab.
 * @param isOpen Whether its chat is in front.
 * @returns Nothing.
 */
function markButtons(tabElement: HTMLElement, isOpen: boolean): void {

  // Every tab has one such button.
  tabElement.querySelectorAll('[role="tab"]').forEach((nameButton) => nameButton.setAttribute("aria-selected", String(isOpen)));
}

/** Shows all chats in one window. */
class ChatsWindow implements OpenWindow {

  /** The window. */
  private readonly context: WindowContext;

  /** The frame. */
  private readonly frame: WindowFrame;

  /** The chats in the order of their tabs. */
  private tabs: readonly ChatTab[] = [];

  /** The chat in front, in lower case. */
  private openName = NO_TEXT;

  /** The newest state, which names the buddies. */
  private newestSnapshot: Optional<DeskSnapshot> = ABSENT;

  /** The titles of the chats by name. */
  private readonly titles = new Map<string, string>();

  /** The row with the tabs. */
  private readonly tabRow = createElement("div", { className: "chat-tabs", identifier: "chat-tabs", attributes: { role: "tablist", "aria-label": translate("Chats") } });

  /** Changes only the tabs that are different. */
  private readonly tabList = new KeyedList(this.tabRow);

  /** The place of the chat in front. */
  private readonly pagePlace = createElement("div", { className: "chat-page", identifier: "chat-page", attributes: { role: "tabpanel" } });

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

    // The tabs stand above the chat.
    this.frame.replaceContent([this.tabRow, this.pagePlace]);

    // The usual keys change the tab.
    document.addEventListener("keydown", (keyboardEvent) => this.handleKey(keyboardEvent));

    // Open the chats that somebody has asked for.
    this.openChats(readOpenChats());

    // The last one is the newest.
    this.showChat((readOpenChats().at(-ONE_STEP) ?? NO_TEXT).toLowerCase());
  }

  /**
   * Receives an event of the desk.
   *
   * @param event The event.
   * @returns Nothing.
   */
  handleEvent(event: DeskEvent): void {

    // The tabs show names and numbers.
    if (event.kind === "snapshot") {

      // Remember the state.
      this.newestSnapshot = createPresent(event.snapshot);
    }

    // Another window wants a chat here.
    if (event.kind === "chat-wanted") {

      // Open it.
      this.openChat(event.screenName);

      // Do not take the chat away in which the person writes.
      if (event.isWanted) {

        // Bring it to the front.
        this.showChat(event.screenName.toLowerCase());
      }
    }

    // Every chat decides for itself.
    this.passEvent(event);

    // The number of new messages can be different.
    this.drawTabs();
  }

  /**
   * Passes an event to all chats.
   *
   * @param event The event.
   * @returns Nothing.
   */
  private passEvent(event: DeskEvent): void {

    // A chat can close itself while it reads the event, so the list must not change.
    this.tabs.forEach((tab) => tab.page.handleEvent(event));
  }

  /**
   * Opens several chats.
   *
   * @param screenNames The buddies.
   * @returns Nothing.
   */
  private openChats(screenNames: readonly string[]): void {

    // Keep the order.
    screenNames.forEach((screenName) => this.openChat(screenName));
  }

  /**
   * Finds the tab of a chat.
   *
   * @param screenName The buddy in lower case.
   * @returns The tab, or an absent value.
   */
  private findTab(screenName: string): Optional<ChatTab> {

    // Names never repeat.
    return findFirst(this.tabs, (tab) => tab.screenName === screenName);
  }

  /**
   * Finds the position of a chat.
   *
   * @param screenName The buddy in lower case.
   * @returns The position, or a negative number.
   */
  private findPosition(screenName: string): number {

    // Names never repeat.
    return this.tabs.findIndex((tab) => tab.screenName === screenName);
  }

  /**
   * Opens a chat behind the others.
   *
   * @param spelledName The buddy as the person has typed the name.
   * @returns Nothing.
   */
  private openChat(spelledName: string): void {

    // Capital letters do not make another buddy.
    const screenName = spelledName.toLowerCase();

    // Each chat has one tab.
    if (this.findTab(screenName).isPresent) {

      // Nothing has to be opened.
      return;
    }

    // The chat gets a place of its own instead of the whole window.
    const element = createElement("div", { className: "chat-page", attributes: { "data-chat": screenName } });

    // It behaves like a window with one chat.
    const page = createChatPage(
      { ...this.context, screenName: spelledName, closeWindow: () => this.closeChat(screenName) },
      {
        changeTitle: (title) => this.changeTitle(screenName, title),
        replaceContent: (content) => element.replaceChildren(...content),
      },
    );

    // Put it at the end.
    this.tabs = [...this.tabs, { screenName, spelledName, page, element }];

    // Remember all of them.
    this.keepTabs();
  }

  /**
   * Remembers which tabs are open.
   *
   * @returns Nothing.
   */
  private keepTabs(): void {

    // Other windows add their wishes to the same list.
    keepOpenChats(this.tabs.map((tab) => tab.spelledName));
  }

  /**
   * Remembers the title of a chat.
   *
   * @param screenName The buddy.
   * @param title The title.
   * @returns Nothing.
   */
  private changeTitle(screenName: string, title: string): void {

    // The title comes back together with the chat.
    this.titles.set(screenName, title);

    // The window shows the title of the chat in front.
    if (screenName === this.openName) {

      // Change it.
      this.frame.changeTitle(title);
    }
  }

  /**
   * Brings a chat to the front.
   *
   * @param screenName The buddy in lower case.
   * @returns Nothing.
   */
  private showChat(screenName: string): void {

    // Look for both chats.
    const [oldTab, newTab] = [this.findTab(this.openName), this.findTab(screenName)];

    // The same chat stays where it is.
    if (!newTab.isPresent || screenName === this.openName) {

      // Nothing changes.
      return;
    }

    // The old one can be closed already.
    if (oldTab.isPresent) {

      // It remembers its place.
      oldTab.value.page.putAside();
    }

    // Remember the new one.
    this.openName = screenName;

    // Show it.
    this.pagePlace.replaceChildren(newTab.value.element);

    // Name the window.
    this.frame.changeTitle(this.titles.get(screenName) ?? screenName);

    // Go on where the person was.
    newTab.value.page.takeBack();

    // Mark the tab.
    this.drawTabs();
  }

  /**
   * Closes a chat.
   *
   * @param screenName The buddy in lower case.
   * @returns Nothing.
   */
  private closeChat(screenName: string): void {

    // Find its position.
    const position = this.findPosition(screenName);

    // A chat can ask twice while it closes.
    if (position < NOTHING) {

      // It is closed already.
      return;
    }

    // Keep the unfinished message.
    readElement(this.tabs, position).page.leave();

    // Take it out of the list.
    this.tabs = [...this.tabs.slice(NOTHING, position), ...this.tabs.slice(position + ONE_STEP)];

    // Remember the others.
    this.keepTabs();

    // A window without a chat makes no sense.
    if (this.tabs.length === NOTHING) {

      // Close it.
      this.context.closeWindow();
    } else {

      // The neighbour comes to the front, unless another chat was there.
      this.showChat(this.findTab(this.openName).isPresent ? this.openName : readElement(this.tabs, Math.min(position, this.tabs.length - ONE_STEP)).screenName);

      // The tab is gone.
      this.drawTabs();
    }
  }

  /**
   * Reacts to keys that count in the whole window.
   *
   * @param keyboardEvent The key.
   * @returns Nothing.
   */
  private handleKey(keyboardEvent: KeyboardEvent): void {

    // Every browser changes tabs this way.
    if (keyboardEvent.ctrlKey && keyboardEvent.key === "Tab") {

      // The keyboard must not move to the next button.
      keyboardEvent.preventDefault();

      // Go in both directions.
      this.moveToTab(keyboardEvent.shiftKey ? -ONE_STEP : ONE_STEP);
    }
  }

  /**
   * Shows a neighbour of the chat in front.
   *
   * @param step How many tabs to move.
   * @returns Nothing.
   */
  private moveToTab(step: number): void {

    // Find the present tab.
    const position = this.findPosition(this.openName);

    // Before the first tab comes the last one.
    this.showChat(readElement(this.tabs, (position + step + this.tabs.length) % this.tabs.length).screenName);
  }

  /**
   * Draws all tabs.
   *
   * @returns Nothing.
   */
  private drawTabs(): void {

    // Only the different ones are touched.
    this.tabList.showEntries(this.describeTabs());
  }

  /**
   * Describes all tabs.
   *
   * @returns The tabs for the list.
   */
  private describeTabs(): readonly KeyedEntry[] {

    // Keep the order.
    return this.tabs.map((tab) => this.describeTab(tab.screenName));
  }

  /**
   * Describes one tab.
   *
   * @param screenName The buddy in lower case.
   * @returns The tab for the list.
   */
  private describeTab(screenName: string): KeyedEntry {

    // The state knows the buddy.
    const buddy = this.newestSnapshot.isPresent ? findBuddy(this.newestSnapshot.value, screenName) : ABSENT;

    // Use the name of the buddy list.
    const [name, unreadCount] = buddy.isPresent ? [nameBuddy(buddy.value), buddy.value.unreadCount] : [screenName, NOTHING];

    // The mark of the open tab changes in place, so that the keyboard stays.
    return {
      key: screenName,
      version: `${name}/${unreadCount}`,
      createLine: () => this.createTab(screenName, name, unreadCount),
      refreshLine: (tabElement) => this.markTab(tabElement, screenName === this.openName),
    };
  }

  /**
   * Marks a tab as the open one, or removes the mark.
   *
   * @param tabElement The tab.
   * @param isOpen Whether its chat is in front.
   * @returns Nothing.
   */
  private markTab(tabElement: HTMLElement, isOpen: boolean): void {

    // The style sheet needs the whole tab.
    tabElement.dataset["isOpen"] = String(isOpen);

    // Screen readers need the button.
    markButtons(tabElement, isOpen);
  }

  /**
   * Draws a tab.
   *
   * @param screenName The buddy in lower case.
   * @param name The name for people.
   * @param unreadCount The number of new messages.
   * @returns The tab.
   */
  private createTab(screenName: string, name: string, unreadCount: number): HTMLElement {

    // The number is only there when something is new.
    const unreadSigns = unreadCount > NOTHING ? [createElement("span", { className: "unread-sign", text: String(unreadCount), attributes: { "aria-label": translate("{count} new messages", { count: String(unreadCount) }) } })] : [];

    // The name brings the chat to the front.
    const nameButton = createButton({ className: "chat-tab-name", hint: name, attributes: { role: "tab" } }, () => this.showChat(screenName), [createElement("span", { text: name }), ...unreadSigns]);

    // Arrow keys move between tabs.
    nameButton.addEventListener("keydown", (keyboardEvent) => this.moveKeyboard(keyboardEvent));

    // A second button closes it.
    const tabElement = createElement("div", { className: "chat-tab", attributes: { "data-tab": screenName, role: "presentation" } }, [nameButton, createButton({ className: "chat-tab-close", text: "✕", hint: translate("Close {name}", { name }) }, () => this.closeChat(screenName))]);

    // So does the middle mouse button.
    tabElement.addEventListener("auxclick", () => this.closeChat(screenName));

    // Return the finished tab.
    return tabElement;
  }

  /**
   * Moves between tabs with the arrow keys.
   *
   * @param keyboardEvent The key.
   * @returns Nothing.
   */
  private moveKeyboard(keyboardEvent: KeyboardEvent): void {

    // Only two keys move.
    if (keyboardEvent.key === "ArrowRight" || keyboardEvent.key === "ArrowLeft") {

      // Show the neighbour.
      this.moveToTab(keyboardEvent.key === "ArrowRight" ? ONE_STEP : -ONE_STEP);

      // Its chat has taken the keyboard, which belongs to the tab.
      focusFirst(this.tabRow.querySelectorAll<HTMLElement>('[data-is-open="true"] [role="tab"]'));
    }
  }
}

/**
 * Opens the window with all chats.
 *
 * @param context The window.
 * @returns The open window.
 */
export function openChatsWindow(context: WindowContext): OpenWindow {

  // The object remembers the tabs.
  return new ChatsWindow(context);
}
