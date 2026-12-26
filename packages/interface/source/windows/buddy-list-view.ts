/**
 * The buddy list.
 */

// The controls, the drawings and the state.
import type { ArchiveView, BuddyChange, BuddyView, DeskSnapshot } from "@chatten/desk-protocol";
import { isScreenName } from "@chatten/foundation";
import { askFirst, askTexts, showToast } from "../components/boxes.ts";
import { createBuddyLine, describeSecondLine } from "../components/buddy-line.ts";
import { ConnectionLine } from "../components/connection-status.ts";
import { chooseNodeColor, describeNode, NODE_PAGE_NAME } from "../components/node-status.ts";
import { attachContextMenu, openContextMenu } from "../components/context-menu.ts";
import { createBanner, createParagraph, createPictureButton, createTextButton } from "../components/controls.ts";
import { ADD_DRAWING, AWAY_DRAWING, DELETE_DRAWING, FOLD_DRAWING, GROUP_DRAWING, INFO_DRAWING, KEY_DRAWING, MESSAGE_DRAWING, NODE_DRAWING, POSTAGE_DRAWING, ROOM_DRAWING } from "../components/drawings.ts";
import { nameBuddy } from "../foundation/buddy-names.ts";
import { askLeaving } from "./room-window.ts";
import { createCheckEntry, createEntry, findFocusedPosition, type MenuEntry, separateEntry } from "../components/menu-list.ts";
import { createMenuBar } from "../components/menu-bar.ts";
import { createPortrait } from "../components/portrait.ts";
import { clickFirst, focusFirst, takeFirst } from "../foundation/element-lists.ts";
import { createButton, createDrawing, createElement } from "../foundation/elements.ts";
import { type KeyedEntry, KeyedList } from "../foundation/keyed-list.ts";
import { readGroupName, showGroupName } from "../foundation/group-names.ts";
import { translate } from "../foundation/language.ts";
import { buddyOrder, changeQuietTime, emptyGroups, followPreferences, isQuietNow, isSwitchedOn, listDensity, readFoldedGroups, toggleFoldedGroup } from "../foundation/preferences.ts";
import { endStaying } from "../foundation/staying-on.ts";
import { changeTheme, readThemeChoice } from "../foundation/theme.ts";
import { findBuddy, type WindowContext } from "../foundation/window-context.ts";
import type { WindowView } from "../foundation/window-catalog.ts";
import { type BuddyGroup, type BuddyListTab, type BuddyOrder, createGroups } from "./buddy-groups.ts";

/** Groups are the first level of the tree. */
const GROUP_LEVEL = "1";

/** Nobody is selected. */
const NOBODY = "";

/** The number of elements in an empty list. */
const NOTHING = 0;

/** The step to the next place. */
const ONE_POSITION = 1;

/** What the program says about itself. */
const ABOUT_TEXT = "Chatten 0.1.0. An IRC server knows who you are. Incordex remembers what you said. Nobody else can read it.";

/** All keys that do something special. */
const KEYBOARD_TEXT = `Arrow keys: move in the list, in menus and between tabs
Enter: open a chat, send a message
Shift and Enter: a new line
Escape: one step back, or close
Ctrl and F: search
Ctrl and N: add a buddy
Ctrl and comma: Setup
Ctrl and W: close a chat
Ctrl and Tab: next chat with tabs`;

/** The steps of the keys that move in the list. */
const LIST_STEPS: ReadonlyMap<string, number> = new Map([
  ["ArrowDown", ONE_POSITION],
  ["ArrowUp", -ONE_POSITION],
]);

/** Finds the lines that the keyboard can reach. */
const LINE_SELECTOR = ".group-label, .buddy";

/** Something that the mouse carries. */
interface DraggedItem {

  /** What it is. */
  readonly kind: "nothing" | "buddy" | "group";

  /** Its name. */
  readonly name: string;
}

/** The mouse carries nothing. */
const NOTHING_DRAGGED: DraggedItem = { kind: "nothing", name: NOBODY };

/** Marks the line on which something would be dropped. */
const DROP_CLASS = "is-drop-place";

/**
 * Leaves one name out of a list.
 *
 * @param groupNames The names.
 * @param unwantedName The name.
 * @returns All others in the same order.
 */
function leaveOut(groupNames: readonly string[], unwantedName: string): readonly string[] {

  // Names never repeat.
  return groupNames.filter((groupName) => groupName !== unwantedName);
}

/**
 * Selects the groups that are folded, or the ones that are not.
 *
 * @param lines The lines of the list.
 * @param isFolded Which of both.
 * @returns The groups. Buddies cannot be folded.
 */
function selectFolded(lines: readonly HTMLElement[], isFolded: boolean): readonly HTMLElement[] {

  // Only groups have the attribute.
  return lines.filter((line) => line.getAttribute("aria-expanded") === String(!isFolded));
}

/** The buddy list. */
export interface BuddyListView {

  /** The elements, which stay the same. */
  readonly content: readonly Node[];

  /** Reacts to a key that was pressed together with the control key. */
  readonly handleKey: (keyboardEvent: KeyboardEvent) => void;

  /** Shows a new state. */
  readonly update: (snapshot: DeskSnapshot) => void;
}

/**
 * Describes Incordex in one line.
 *
 * @param archive What is known about Incordex.
 * @returns The line.
 */
export function describeArchive(archive: ArchiveView): string {

  // Each state has its own words.
  switch (archive.state) {
    case "searching":
      return translate("Looking for Incordex...");
    case "unreachable":
      return translate("Incordex node not reachable");
    case "needs-postage":
      return translate("Out of postage");
    case "building-cabinet":
      return translate("Building your cabinet...");
    case "ready":
      return archive.waitingMessageCount > NOTHING ? translate("Saving {count} to Incordex...", { count: String(archive.waitingMessageCount) }) : translate("Everything is saved");
  }
}

/**
 * Leaves a line as it is.
 *
 * @returns Nothing.
 */
function keepLine(): void {

  // The line shows everything already.
}

/** Draws the buddy list and remembers what is selected. */
class BuddyList {

  /** The window. */
  private readonly context: WindowContext;

  /** Shows a message box. */
  private readonly showMessage: (text: string) => void;

  /** The selected buddy. */
  private selectedName = NOBODY;

  /** The page that is shown. */
  private tab: BuddyListTab = "online";

  /** The newest state. */
  private snapshot: DeskSnapshot;

  /** The list. */
  private readonly listElement = createElement("div", { className: "buddy-tree", identifier: "buddy-tree", attributes: { role: "tree", "aria-label": translate("Buddies") } });

  /** The visible groups and buddies. */
  private readonly lineList = new KeyedList(this.listElement);

  /** The words of the search. */
  private readonly searchField = createElement("input", {
    className: "text-field list-search",
    identifier: "list-search",
    attributes: { name: "list-search", type: "search", placeholder: translate("Search, or write to a new name"), "aria-label": translate("Search, or write to a new name"), autocomplete: "off", spellcheck: "false" },
  });

  /** What stands below the list when it is empty, or when a search finds nobody. */
  private readonly emptyPlace = createElement("div", { className: "empty-place", identifier: "empty-place" });

  /** What the empty place shows, so that it is not drawn without need. */
  private shownEmptyText = "not drawn";

  /** What is dragged at the moment. */
  private draggedItem: DraggedItem = NOTHING_DRAGGED;

  /** The page whose buttons are shown. */
  private shownToolbar = "";

  /** The reminder to check the recovery words. */
  private readonly wordsHint = createButton({ className: "saving-hint", identifier: "words-hint" }, () => this.open("recovery-words", NOBODY), [
    createDrawing(KEY_DRAWING, "hint-picture"),
    createElement("span", { className: "hint-words", text: translate("Without your recovery words, a lost computer means lost chats.") }, [createElement("strong", { text: translate("Check your words") })]),
  ]);

  /** The buttons that belong to the page. */
  private readonly toolbarElement = createElement("div", { className: "picture-row buddy-toolbar", identifier: "buddy-toolbar" });

  /** The line about Incordex. */
  private readonly archiveElement = createElement("span", { identifier: "archive-text" });

  /** Opens the settings of the own node. Its dot shows how the node is. */
  private readonly nodeButton = createButton({ className: "node-button", identifier: "node-button" }, () => this.open("setup", NODE_PAGE_NAME), [
    createDrawing(NODE_DRAWING, "node-picture"),
    createElement("span", { className: "node-dot", identifier: "node-dot" }),
  ]);

  /** The line about the own status. */
  private readonly ownStatusElement = createElement("span", { className: "own-status", identifier: "own-status" });

  /** The line about the connection. */
  private readonly connectionLine: ConnectionLine;

  /** The own name. */
  private readonly ownNameElement = createElement("span", { className: "own-line-name", identifier: "own-line-name" });

  /** The place of the own picture. */
  private readonly ownPortraitPlace = createElement("span", { className: "portrait-place", identifier: "own-portrait-place" });

  /** The hint for people whose chats cannot be saved yet. */
  private readonly savingHint = createButton({ className: "saving-hint", identifier: "saving-hint" }, () => this.open("saving", NOBODY), [
    createDrawing(POSTAGE_DRAWING, "hint-picture"),
    createElement("span", { className: "hint-words", text: translate("Your chats are not saved yet.") }, [createElement("strong", { text: translate("Get postage") })]),
  ]);

  /** The first tab. */
  private readonly onlineTab = createButton({ className: "tab", identifier: "online-tab", text: translate("Online") }, () => this.selectTab("online"));

  /** The second tab. */
  private readonly setupTab = createButton({ className: "tab", identifier: "setup-tab", text: translate("List Setup") }, () => this.selectTab("setup"));

  /**
   * Prepares the list.
   *
   * @param context The window.
   * @param snapshot The state.
   * @param showMessage Shows a message box.
   */
  constructor(context: WindowContext, snapshot: DeskSnapshot, showMessage: (text: string) => void) {

    // Keep the window.
    this.context = context;

    // Keep the way to show messages.
    this.showMessage = showMessage;

    // Keep the state.
    this.snapshot = snapshot;

    // One click ends every pause.
    this.connectionLine = new ConnectionLine(() => context.sendCommand({ kind: "connect-now" }));

    // Search while the person types.
    this.searchField.addEventListener("input", () => this.update(this.snapshot));

    // The keyboard can go on from there.
    this.searchField.addEventListener("keydown", (keyboardEvent) => this.handleSearchKey(keyboardEvent));

    // Arrow keys move in the list.
    this.listElement.addEventListener("keydown", (keyboardEvent) => this.moveInList(keyboardEvent));

    // Setup can change the look of the list at any time.
    followPreferences(() => this.update(this.snapshot));
  }

  /**
   * Creates the elements that stay the same.
   *
   * @returns The content of the window.
   */
  createContent(): readonly Node[] {

    // The list grows with the window.
    return [
      this.createMenu(),
      createBanner(),
      this.createOwnLine(),
      this.connectionLine.element,
      this.savingHint,
      this.wordsHint,
      createElement("div", { className: "tab-row", identifier: "tab-row" }, [this.onlineTab, this.setupTab]),
      this.searchField,
      this.listElement,
      this.emptyPlace,
      this.toolbarElement,
      createElement("div", { className: "bottom-bar", identifier: "bottom-bar" }, [
        createButton({ className: "status-bar", identifier: "archive-bar", hint: translate("Your chats on Incordex") }, () => this.open(this.snapshot.archive.state === "needs-postage" ? "saving" : "postage", NOBODY), [
          createDrawing(POSTAGE_DRAWING, "status-picture"),
          this.archiveElement,
        ]),
        this.nodeButton,
      ]),
    ];
  }

  /**
   * Shows a new state.
   *
   * @param snapshot The state.
   * @returns Nothing.
   */
  update(snapshot: DeskSnapshot): void {

    // Keep the state for clicks.
    this.snapshot = snapshot;

    // Mark the current tab.
    this.onlineTab.setAttribute("aria-pressed", String(this.tab === "online"));

    // Mark the other tab.
    this.setupTab.setAttribute("aria-pressed", String(this.tab === "setup"));

    // Keep the position of the list.
    const scrollPosition = this.listElement.scrollTop;

    // Draw the list again.
    this.drawList();

    // Return to the position.
    this.listElement.scrollTop = scrollPosition;

    // Draw the fitting buttons.
    this.showToolbar();

    // Describe Incordex.
    this.archiveElement.textContent = describeArchive(snapshot.archive);

    // Show how the own node is.
    this.nodeButton.dataset["color"] = chooseNodeColor(snapshot.node);

    // The color alone does not reach everybody.
    this.nodeButton.title = translate("Own node: {state}", { state: describeNode(snapshot.node) });

    // Screen readers get the same words.
    this.nodeButton.setAttribute("aria-label", this.nodeButton.title);

    // Say when the server is away.
    this.connectionLine.update(snapshot.connection);

    // Without a connection, the list shows its last state.
    this.listElement.classList.toggle("is-uncertain", snapshot.phase === "reconnecting");

    // Offer help with the first coins.
    this.savingHint.hidden = snapshot.archive.state !== "needs-postage" || !this.connectionLine.element.hidden;

    // One reminder at a time is enough.
    this.wordsHint.hidden = snapshot.self.areWordsConfirmed || !this.savingHint.hidden || !this.connectionLine.element.hidden;

    // Describe the person.
    this.updateOwnStatus();
  }

  /**
   * Draws the groups and the buddies.
   *
   * @returns Nothing.
   */
  private drawList(): void {

    // Every setting counts at once.
    const groups = createGroups(this.snapshot, { tab: this.tab, order: buddyOrder.read(), areEmptyGroupsVisible: emptyGroups.read() === "visible", query: this.searchField.value });

    // The style sheet makes everything smaller.
    this.listElement.classList.toggle("is-compact", listDensity.read() === "compact");

    // A search looks into folded groups too.
    const foldedGroups = this.searchField.value.trim() === NOBODY ? readFoldedGroups() : new Set<string>();

    // Draw what is different.
    this.lineList.showEntries(this.describeGroups(groups, foldedGroups));

    // Help when there is nobody.
    this.showEmptyPlace();
  }

  /**
   * Shows help when the list is empty, and a way to write to somebody new.
   *
   * @returns Nothing.
   */
  private showEmptyPlace(): void {

    // Read the search.
    const typedName = this.searchField.value.trim();

    // A new name can be typed directly.
    const isNewName = isScreenName(typedName) && !findBuddy(this.snapshot, typedName).isPresent;

    // Everybody starts without buddies.
    const isFirstTime = this.snapshot.buddies.length === NOTHING && typedName === NOBODY;

    // Describe what is needed.
    const nextText = isNewName ? typedName : isFirstTime ? this.snapshot.self.screenName : NOBODY;

    // Drawing it again would lose the keyboard.
    if (nextText !== this.shownEmptyText) {

      // Remember it.
      this.shownEmptyText = nextText;

      // Show one of both, or nothing.
      this.emptyPlace.replaceChildren(...(isNewName ? [createTextButton("write-new-button", translate("Write to {name}", { name: typedName }), () => this.open("conversation", typedName))] : isFirstTime ? this.createFirstHelp() : []));
    }

    // Without help, the list needs the space.
    this.emptyPlace.hidden = nextText === NOBODY;

    // Somebody without buddies has nothing to search.
    this.listElement.hidden = isFirstTime;
  }

  /**
   * Signs off. The next start asks for the password again.
   *
   * @returns Nothing.
   */
  private signOff(): void {

    // Somebody who leaves does not want to come back by themselves.
    endStaying(this.context, this.snapshot.self.screenName);

    // Say goodbye.
    this.context.sendCommand({ kind: "sign-off" });
  }

  /**
   * Reacts to keys that count everywhere in the window.
   *
   * @param keyboardEvent The key, together with the control key.
   * @returns Nothing.
   */
  handleKey(keyboardEvent: KeyboardEvent): void {

    // The web view has other meanings for both keys.
    switch (keyboardEvent.key.toLowerCase()) {
      case "f":
        keyboardEvent.preventDefault();
        this.searchField.focus();
        break;
      case "n":
        keyboardEvent.preventDefault();
        this.open("add-buddy", NOBODY);
        break;
      default:
        break;
    }
  }

  /**
   * Moves the keyboard through the list.
   *
   * @param keyboardEvent The key.
   * @returns Nothing.
   */
  private moveInList(keyboardEvent: KeyboardEvent): void {

    // Every group and every buddy is one stop.
    const lines = Array.from(this.listElement.querySelectorAll<HTMLElement>(LINE_SELECTOR));

    // Find the present stop.
    const position = findFocusedPosition(lines);

    // Only two keys move.
    const step = LIST_STEPS.get(keyboardEvent.key) ?? NOTHING;

    // The ends of the list are firm.
    if (step !== NOTHING && position + step >= NOTHING) {

      // The list must not scroll by itself.
      keyboardEvent.preventDefault();

      // Go to the next line, if there is one.
      focusFirst(lines.slice(position + step));
    }

    // The other two arrows fold groups.
    if (keyboardEvent.key === "ArrowLeft" || keyboardEvent.key === "ArrowRight") {

      // Only a group can be folded, and only in one direction.
      clickFirst(selectFolded(lines.slice(Math.max(position, NOTHING), position + ONE_POSITION), keyboardEvent.key === "ArrowRight"));
    }
  }

  /**
   * Explains the first steps.
   *
   * @returns The elements in order.
   */
  private createFirstHelp(): readonly Node[] {

    // The own name is what a friend needs.
    const { screenName } = this.snapshot.self;

    // Two ways lead to the first chat.
    return [
      createElement("strong", { text: translate("Nobody here yet") }),
      createParagraph(translate("Add somebody by their screen name, or tell a friend yours: {name}", { name: screenName })),
      createTextButton("first-buddy-button", translate("Add a Buddy"), () => this.open("add-buddy", NOBODY)),
      ...(this.snapshot.self.pictureName === NOBODY ? [createTextButton("first-picture-button", translate("Choose a Picture"), () => this.open("picture", NOBODY))] : []),
      createTextButton("copy-name-button", translate("Copy My Name"), () => {

        // Tell the person how it went.
        navigator.clipboard
          .writeText(screenName)
          .then(() => showToast(translate("Copied")))
          .catch(() => showToast(screenName));
      }),
    ];
  }

  /**
   * Reacts to keys in the search.
   *
   * @param keyboardEvent The key.
   * @returns Nothing.
   */
  private handleSearchKey(keyboardEvent: KeyboardEvent): void {

    // Escape empties the field.
    if (keyboardEvent.key === "Escape") {

      // Show everybody again.
      this.searchField.value = NOBODY;

      // Draw the list.
      this.update(this.snapshot);
    }

    // The enter key opens the first result.
    if (keyboardEvent.key === "Enter") {

      // A new name has a button instead.
      clickFirst(this.emptyPlace.querySelectorAll<HTMLElement>("#write-new-button"));

      // Open the first buddy.
      this.openFirstResult();
    }

    // The arrow leads into the list.
    if (keyboardEvent.key === "ArrowDown") {

      // Do not move the cursor.
      keyboardEvent.preventDefault();

      // Go to the first buddy.
      focusFirst(this.listElement.querySelectorAll<HTMLElement>(".buddy"));
    }
  }

  /**
   * Opens the chat with the first result of the search.
   *
   * @returns Nothing.
   */
  private openFirstResult(): void {

    // Look for the first line.
    const firstLine = takeFirst(this.listElement.querySelectorAll<HTMLElement>(".buddy"));

    // The search can find nobody.
    if (firstLine.isPresent && this.searchField.value.trim() !== NOBODY) {

      // Open the chat.
      this.open("conversation", firstLine.value.dataset["screenName"] ?? NOBODY);
    }
  }

  /**
   * Creates the line with the own name. A click offers everything about the own status.
   *
   * @returns The line.
   */
  private createOwnLine(): HTMLElement {

    // The menu opens below the line.
    const ownLine = createButton(
      { className: "own-line", identifier: "own-line", hint: translate("Change your status"), attributes: { "aria-haspopup": "menu" } },
      () => {

        // Measure the line.
        const { left, bottom } = ownLine.getBoundingClientRect();

        // Offer what is possible.
        openContextMenu(this.listStatusEntries(), left, bottom);
      },
      [this.ownPortraitPlace, createElement("span", { className: "own-words" }, [this.ownNameElement, this.ownStatusElement])],
    );

    // Return the finished line.
    return ownLine;
  }

  /**
   * Lists everything about the own status.
   *
   * @returns The lines of the menu.
   */
  private listStatusEntries(): readonly MenuEntry[] {

    // Read the present status.
    const { awayText } = this.snapshot.self;

    // Quiet is something else than away.
    const isQuiet = isQuietNow();

    // The own messages are one click away.
    return [
      createCheckEntry(translate("Online"), awayText === NOBODY, () => this.context.sendCommand({ kind: "set-away", awayText: NOBODY })),
      ...this.listAwayEntries(),
      createEntry(translate("Away Message..."), () => this.open("away", NOBODY)),
      separateEntry(createCheckEntry(translate("Do Not Disturb"), isQuiet, () => this.changeQuiet(isQuiet ? "off" : "on"))),
      ...(isQuiet ? [] : [createEntry(translate("Do Not Disturb for One Hour"), () => this.changeQuiet("hour"))]),
      separateEntry(createEntry(translate("Buddy Picture..."), () => this.open("picture", NOBODY))),
      createEntry(translate("Edit Profile..."), () => this.open("profile", NOBODY)),
    ];
  }

  /**
   * Lists the away messages that the person has written.
   *
   * @returns The lines of the menu.
   */
  private listAwayEntries(): readonly MenuEntry[] {

    // Mark the present one.
    return this.snapshot.self.awayMessages.map((awayMessage) => createCheckEntry(translate("Away: {text}", { text: awayMessage }), this.snapshot.self.awayText === awayMessage, () => this.context.sendCommand({ kind: "set-away", awayText: awayMessage })));
  }

  /**
   * Starts or ends the quiet time.
   *
   * @param choice Whether it ends, lasts for one hour, or stays.
   * @returns Nothing.
   */
  private changeQuiet(choice: "off" | "hour" | "on"): void {

    // All windows look there.
    changeQuietTime(choice);

    // Show it below the name.
    this.updateOwnStatus();
  }

  /**
   * Describes the own status.
   *
   * @returns Nothing.
   */
  private updateOwnStatus(): void {

    // Read the person.
    const { screenName, pictureName, awayText, warningLevel } = this.snapshot.self;

    // Show the picture as buddies see it.
    this.ownPortraitPlace.replaceChildren(createPortrait(screenName, pictureName, "own-portrait"));

    // Show the name.
    this.ownNameElement.textContent = screenName;

    // A warning level is shown as in the original messenger.
    const warningText = warningLevel > NOTHING ? ` (${warningLevel}%)` : "";

    // Somebody who wants peace should not forget it.
    const onlineText = this.snapshot.phase === "reconnecting" ? translate("Offline") : isQuietNow() ? translate("Online, do not disturb") : translate("Online");

    // The most common status is short.
    this.ownStatusElement.textContent = `${awayText === NOBODY ? onlineText : translate("Away: {text}", { text: awayText })}${warningText}`;
  }

  /**
   * Creates the menu bar.
   *
   * @returns The bar.
   */
  private createMenu(): HTMLElement {

    // The words are the ones that everybody remembers.
    return createMenuBar([
      {
        label: translate("My Chatten"),
        createEntries: () => [
          createEntry(translate("Away Message..."), () => this.open("away", NOBODY)),
          createEntry(translate("Buddy Picture..."), () => this.open("picture", NOBODY)),
          createEntry(translate("Edit Profile..."), () => this.open("profile", NOBODY)),
          createEntry(translate("Recovery Words..."), () => this.open("recovery-words", NOBODY)),
          createEntry(translate("Postage..."), () => this.open("postage", NOBODY)),
          separateEntry(createEntry(translate("Setup..."), () => this.open("setup", NOBODY))),
          separateEntry(createEntry(translate("Sign Off"), () => this.signOff())),
          createEntry(translate("Quit Chatten"), this.context.quitProgram),
        ],
      },
      {
        label: translate("People"),
        createEntries: () => [
          createEntry(translate("Send Instant Message"), () => this.openForSelection("conversation")),
          createEntry(translate("Get Buddy Info"), () => this.openForSelection("buddy-info")),
          createEntry(translate("Send Postage"), () => this.openForSelection("postage")),
          separateEntry(createEntry(translate("Add a Buddy..."), () => this.open("add-buddy", NOBODY))),
          createEntry(translate("New Chat Room..."), () => this.open("room", NOBODY)),
        ],
      },
      {
        label: translate("View"),
        createEntries: () => [
          this.createOrderEntry("presence", translate("Online First")),
          this.createOrderEntry("name", translate("By Name")),
          this.createOrderEntry("newest", translate("Newest Chat First")),
          separateEntry(createCheckEntry(translate("Compact List"), listDensity.read() === "compact", () => this.changeView(() => listDensity.change(listDensity.read() === "compact" ? "roomy" : "compact")))),
          createCheckEntry(translate("Empty Groups"), emptyGroups.read() === "visible", () => this.changeView(() => emptyGroups.change(emptyGroups.read() === "visible" ? "hidden" : "visible"))),
          separateEntry(createCheckEntry(translate("Light Theme"), readThemeChoice() === "light", () => changeTheme("light"))),
          createCheckEntry(translate("Dark Theme"), readThemeChoice() === "dark", () => changeTheme("dark")),
          createCheckEntry(translate("Theme of the System"), readThemeChoice() === "system", () => changeTheme("system")),
        ],
      },
      { label: translate("Help"), createEntries: () => [createEntry(translate("Keyboard..."), () => this.showMessage(translate(KEYBOARD_TEXT))), createEntry(translate("About Chatten"), () => this.showMessage(translate(ABOUT_TEXT)))] },
    ]);
  }

  /**
   * Creates the line of the menu for an order.
   *
   * @param order The order.
   * @param label What the line says.
   * @returns The line.
   */
  private createOrderEntry(order: BuddyOrder, label: string): MenuEntry {

    // Mark the present order.
    return createCheckEntry(label, buddyOrder.read() === order, () => this.changeView(() => buddyOrder.change(order)));
  }

  /**
   * Changes a setting of the list, and draws the list again.
   *
   * @param change Changes the setting.
   * @returns Nothing.
   */
  private changeView(change: () => void): void {

    // Other windows notice it by themselves.
    change();

    // This one does not.
    this.update(this.snapshot);
  }

  /**
   * Shows the buttons of the page.
   *
   * @returns Nothing.
   */
  private showToolbar(): void {

    // One button has two meanings.
    const isAway = this.snapshot.self.awayText !== NOBODY;

    // Describe the buttons.
    const nextToolbar = `${this.tab}/${String(isAway)}`;

    // Drawing them again would lose the keyboard.
    if (nextToolbar !== this.shownToolbar) {

      // Remember the buttons.
      this.shownToolbar = nextToolbar;

      // Draw them.
      this.toolbarElement.replaceChildren(...(this.tab === "setup" ? this.createSetupButtons() : this.createTalkButtons(isAway)));
    }
  }

  /**
   * Creates the buttons that change the list.
   *
   * @returns The buttons.
   */
  private createSetupButtons(): readonly HTMLElement[] {

    // Everything else is in the menus of the lines.
    return [
      createPictureButton("add-buddy-button", translate("Add"), ADD_DRAWING, () => this.open("add-buddy", NOBODY)),
      createPictureButton("new-group-button", translate("Group"), GROUP_DRAWING, () => this.askNewGroup()),
      createPictureButton("delete-buddy-button", translate("Delete"), DELETE_DRAWING, () => this.removeSelection()),
    ];
  }

  /**
   * Creates the buttons for talking.
   *
   * @param isAway Whether the person is away.
   * @returns The buttons.
   */
  private createTalkButtons(isAway: boolean): readonly HTMLElement[] {

    // These are the ones of the original messenger.
    return [
      createPictureButton("message-button", translate("IM"), MESSAGE_DRAWING, () => this.openForSelection("conversation")),
      createPictureButton("info-button", translate("Info"), INFO_DRAWING, () => this.openForSelection("buddy-info")),
      createPictureButton("room-button", translate("Room"), ROOM_DRAWING, () => this.open("room", NOBODY)),
      createPictureButton("away-button", isAway ? translate("I'm Back") : translate("Away"), AWAY_DRAWING, () => this.changeAway()),
    ];
  }

  /**
   * Opens the away window, or ends the absence.
   *
   * @returns Nothing.
   */
  private changeAway(): void {

    // The button has two meanings.
    if (this.snapshot.self.awayText === NOBODY) {

      // Ask for the text.
      this.open("away", NOBODY);
    } else {

      // The person is back.
      this.context.sendCommand({ kind: "set-away", awayText: NOBODY });
    }
  }

  /**
   * Opens a window.
   *
   * @param view The window.
   * @param screenName The buddy, or an empty text.
   * @returns Nothing.
   */
  private open(view: WindowView, screenName: string): void {

    // Look for a room.
    const buddy = findBuddy(this.snapshot, screenName);

    // A room has no key card and no wallet, but it has people.
    const isPersonWindow = view === "buddy-info" || view === "postage";

    // The host shows an open window again.
    this.context.openWindow({ view: buddy.isPresent && buddy.value.isRoom && isPersonWindow ? "room" : view, screenName });
  }

  /**
   * Opens a window for the selected buddy.
   *
   * @param view The window.
   * @returns Nothing.
   */
  private openForSelection(view: WindowView): void {

    // The person may have selected nobody.
    if (this.selectedName === NOBODY) {

      // Explain what to do.
      this.showMessage(translate("Please select a buddy first."));
    } else {

      // Open the window.
      this.open(view, this.selectedName);
    }
  }

  /**
   * Removes the selected buddy from the buddy list.
   *
   * @returns Nothing.
   */
  private removeSelection(): void {

    // Look for the buddy.
    const buddy = findBuddy(this.snapshot, this.selectedName);

    // Rooms are left, not removed.
    if (buddy.isPresent && buddy.value.isRoom && !buddy.value.hasLeftRoom) {

      // Ask first.
      askLeaving(this.context, buddy.value);
    } else if (buddy.isPresent && buddy.value.groupName !== NOBODY) {

      // People from outside of the list cannot be removed from it.
      this.removeBuddy(buddy.value);
    } else {

      // Explain the problem.
      this.showMessage(translate("Please select a buddy first."));
    }
  }

  /**
   * Removes a buddy, and offers the way back.
   *
   * @param buddy The buddy.
   * @returns Nothing.
   */
  private removeBuddy(buddy: BuddyView): void {

    // Read what is needed for the way back.
    const { screenName, groupName } = buddy;

    // Do it at once. The chat stays.
    this.context.sendCommand({ kind: "remove-buddy", screenName });

    // A wrong click is easy to repair.
    showToast(translate("{name} is off your list.", { name: screenName }), translate("Undo"), () => this.context.sendCommand({ kind: "add-buddy", screenName, groupName }));
  }

  /**
   * Blocks a buddy or ends that, and offers the way back.
   *
   * @param buddy The buddy.
   * @returns Nothing.
   */
  private changeBlock(buddy: BuddyView): void {

    // Read what is needed for the way back.
    const { screenName, isBlocked } = buddy;

    // Do it at once.
    this.context.sendCommand({ kind: isBlocked ? "unblock" : "block", screenName });

    // A wrong click is easy to repair.
    showToast(isBlocked ? translate("{name} can write to you again.", { name: screenName }) : translate("You have blocked {name}.", { name: screenName }), translate("Undo"), () =>
      this.context.sendCommand({ kind: isBlocked ? "block" : "unblock", screenName }),
    );
  }

  /**
   * Lists what one can do with a buddy.
   *
   * @param buddy The buddy.
   * @returns The lines of the menu.
   */
  private listBuddyEntries(buddy: BuddyView): readonly MenuEntry[] {

    // Read what decides about the lines.
    const { screenName, groupName, isBlocked, isFavorite, isMuted, isAwaited } = buddy;

    // Somebody who is not on the list can come onto it.
    const isListed = groupName !== NOBODY;

    // Strangers need a decision first.
    const requestEntries = buddy.isRequest ? [createEntry(translate("Accept"), () => this.context.sendCommand({ kind: "accept-buddy", screenName }))] : [];

    // Only news can be read.
    const readEntries = buddy.unreadCount > NOTHING ? [createEntry(translate("Mark as Read"), () => this.context.sendCommand({ kind: "mark-read", screenName, isBuddyTold: isSwitchedOn("readSigns") }))] : [];

    // Only somebody who is gone can come back.
    const awaitEntries = buddy.presence === "offline" && !isBlocked ? [createCheckEntry(translate("Tell Me When Online"), isAwaited, () => this.changeBuddy(screenName, { isAwaited: !isAwaited }))] : [];

    // These lines need a place on the list.
    const listEntries = isListed
      ? [createCheckEntry(translate("Favorite"), isFavorite, () => this.changeBuddy(screenName, { isFavorite: !isFavorite })), createEntry(translate("Move to Group..."), () => this.open("add-buddy", screenName)), createEntry(translate("Remove from List"), () => this.removeBuddy(buddy))]
      : [createEntry(translate("Add to Buddy List..."), () => this.open("add-buddy", screenName))];

    // The most common line comes first.
    return [
      createEntry(translate("Send Instant Message"), () => this.open("conversation", screenName)),
      ...requestEntries,
      ...readEntries,
      createEntry(translate("Get Buddy Info"), () => this.open("buddy-info", screenName)),
      createEntry(translate("Send Postage..."), () => this.open("postage", screenName)),
      separateEntry(createEntry(translate("Nickname and Note..."), () => this.askNames(buddy))),
      createCheckEntry(translate("No Sounds"), isMuted, () => this.changeBuddy(screenName, { isMuted: !isMuted })),
      ...awaitEntries,
      ...listEntries,
      separateEntry(createEntry(isBlocked ? translate("Unblock") : translate("Block"), () => this.changeBlock(buddy))),
    ];
  }

  /**
   * Lists what one can do with a chat room.
   *
   * @param room The room.
   * @returns The lines of the menu.
   */
  private listRoomEntries(room: BuddyView): readonly MenuEntry[] {

    // Read what decides about the lines.
    const { screenName, isFavorite, isMuted, hasLeftRoom } = room;

    // Only news can be read.
    const readEntries = room.unreadCount > NOTHING ? [createEntry(translate("Mark as Read"), () => this.context.sendCommand({ kind: "mark-read", screenName, isBuddyTold: false }))] : [];

    // A room that the person has left is only a memory.
    const memberEntries = hasLeftRoom
      ? []
      : [
          createEntry(translate("People in This Room..."), () => this.open("room", screenName)),
          separateEntry(createCheckEntry(translate("Favorite"), isFavorite, () => this.changeBuddy(screenName, { isFavorite: !isFavorite }))),
          createCheckEntry(translate("No Sounds"), isMuted, () => this.changeBuddy(screenName, { isMuted: !isMuted })),
          separateEntry(createEntry(translate("Leave Room..."), () => askLeaving(this.context, room))),
        ];

    // The most common line comes first.
    return [createEntry(translate("Open Room"), () => this.open("conversation", screenName)), ...readEntries, createEntry(translate("Nickname and Note..."), () => this.askNames(room)), ...memberEntries];
  }

  /**
   * Changes what the person knows about a buddy.
   *
   * @param screenName The buddy.
   * @param change The changed parts.
   * @returns Nothing.
   */
  private changeBuddy(screenName: string, change: Partial<BuddyChange>): void {

    // The desk keeps it for all computers.
    this.context.sendCommand({ kind: "change-buddy", screenName, change });
  }

  /**
   * Asks for a nickname and a note.
   *
   * @param buddy The buddy.
   * @returns Nothing.
   */
  private askNames(buddy: BuddyView): void {

    // The buddy never sees either of them.
    askTexts(
      [
        { identifier: "nickname", label: translate("Nickname for {name}, only for you", { name: buddy.isRoom ? nameBuddy(buddy) : buddy.screenName }), type: "text", value: buddy.nickname },
        { identifier: "note", label: translate("Note, only for you"), type: "text", value: buddy.note },
      ],
      translate("OK"),
      ([nickname = NOBODY, note = NOBODY]) => this.changeBuddy(buddy.screenName, { nickname, note }),
    );
  }

  /**
   * Shows another page.
   *
   * @param tab The page.
   * @returns Nothing.
   */
  private selectTab(tab: BuddyListTab): void {

    // Remember the page.
    this.tab = tab;

    // Draw it.
    this.update(this.snapshot);
  }

  /**
   * Selects a buddy.
   *
   * @param buddyElement The line of the buddy.
   * @param screenName The buddy.
   * @returns Nothing.
   */
  private selectBuddy(buddyElement: HTMLElement, screenName: string): void {

    // Remember the buddy.
    this.selectedName = screenName;

    // Take the mark away from everybody else.
    this.clearSelectionMarks();

    // Mark the line. Drawing the whole list again would break a double click.
    buddyElement.setAttribute("aria-selected", "true");
  }

  /**
   * Takes the selection mark away from all lines.
   *
   * @returns Nothing.
   */
  private clearSelectionMarks(): void {

    // At most one line has the mark.
    this.listElement.querySelectorAll("[aria-selected='true']").forEach((buddyElement) => buddyElement.setAttribute("aria-selected", "false"));
  }

  /**
   * Describes all groups for the list.
   *
   * @param groups The groups.
   * @param foldedGroups The names of the folded groups.
   * @returns The lines.
   */
  private describeGroups(groups: readonly BuddyGroup[], foldedGroups: ReadonlySet<string>): readonly KeyedEntry[] {

    // The members follow their group.
    return groups.flatMap((group) => [this.describeGroup(group, foldedGroups.has(group.name)), ...(foldedGroups.has(group.name) ? [] : this.describeBuddies(group, listDensity.read() === "roomy"))]);
  }

  /**
   * Describes the line of a group.
   *
   * @param group The group.
   * @param isFolded Whether its members are hidden.
   * @returns The line.
   */
  private describeGroup(group: BuddyGroup, isFolded: boolean): KeyedEntry {

    // The line stays the same until one of these changes.
    return { key: `group/${group.name}`, version: `${group.countText}/${isFolded}/${this.tab}`, createLine: () => this.createGroupLine(group, isFolded), refreshLine: keepLine };
  }

  /**
   * Draws the line of a group.
   *
   * @param group The group.
   * @param isFolded Whether its members are hidden.
   * @returns The line.
   */
  private createGroupLine(group: BuddyGroup, isFolded: boolean): HTMLElement {

    // Own groups can be dragged to another place.
    const dragAttributes: Readonly<Record<string, string>> = group.isOwn && this.tab === "setup" ? { draggable: "true" } : {};

    // One click folds the group.
    const groupLine = createButton(
      { className: "group-label", attributes: { role: "treeitem", "aria-level": GROUP_LEVEL, "aria-expanded": String(!isFolded), "data-group": group.name, ...dragAttributes } },
      () => this.changeView(() => toggleFoldedGroup(group.name)),
      [createDrawing(FOLD_DRAWING, "fold-picture"), createElement("span", { text: `${group.isOwn ? showGroupName(group.name) : translate(group.name)} ${group.countText}` })],
    );

    // Fixed groups have nothing to change.
    if (group.isOwn) {

      // Offer everything that one can do with a group.
      attachContextMenu(groupLine, () => this.listGroupEntries(group.name));

      // Buddies and groups can be dropped here.
      this.acceptDrops(groupLine, group.name);
    }

    // Remember what is dragged.
    this.offerDrag(groupLine, { kind: "group", name: group.name });

    // Return the finished line.
    return groupLine;
  }

  /**
   * Lists what one can do with a group.
   *
   * @param groupName The group.
   * @returns The lines of the menu.
   */
  private listGroupEntries(groupName: string): readonly MenuEntry[] {

    // Moving needs the present place.
    const position = this.snapshot.groupNames.indexOf(groupName);

    // The keyboard can do everything that the mouse can drag.
    return [
      createEntry(translate("Rename..."), () => this.askGroupName(groupName)),
      createEntry(translate("New Group..."), () => this.askNewGroup()),
      createEntry(translate("Move Up"), () => this.moveGroup(groupName, position - ONE_POSITION)),
      createEntry(translate("Move Down"), () => this.moveGroup(groupName, position + ONE_POSITION)),
      separateEntry(createEntry(translate("Delete Group"), () => this.askGroupDeletion(groupName))),
    ];
  }

  /**
   * Asks for a new name of a group.
   *
   * @param groupName The group.
   * @returns Nothing.
   */
  private askGroupName(groupName: string): void {

    // Start with the present name.
    askTexts([{ identifier: "new-group-name", label: translate("Name of the group"), type: "text", value: showGroupName(groupName) }], translate("Rename"), ([newName = NOBODY]) => this.context.sendCommand({ kind: "rename-group", groupName, newName: readGroupName(newName) }));
  }

  /**
   * Asks for the name of a new group.
   *
   * @returns Nothing.
   */
  private askNewGroup(): void {

    // The new group stands at the top, where the person sees it.
    askTexts([{ identifier: "new-group-name", label: translate("Name of the group"), type: "text", value: NOBODY }], translate("Create"), ([newName = NOBODY]) => this.context.sendCommand({ kind: "arrange-groups", groupNames: [readGroupName(newName), ...this.snapshot.groupNames] }));
  }

  /**
   * Asks before a group is deleted.
   *
   * @param groupName The group.
   * @returns Nothing.
   */
  private askGroupDeletion(groupName: string): void {

    // The members would be hard to collect again.
    askFirst(translate("Delete the group {name}? Its buddies move to the first group.", { name: showGroupName(groupName) }), translate("Delete"), () => this.context.sendCommand({ kind: "delete-group", groupName }));
  }

  /**
   * Moves a group to another place.
   *
   * @param groupName The group.
   * @param position The new place.
   * @returns Nothing.
   */
  private moveGroup(groupName: string, position: number): void {

    // Take the group out of the list.
    const otherNames = leaveOut(this.snapshot.groupNames, groupName);

    // Places outside of the list are the first and the last one.
    this.context.sendCommand({ kind: "arrange-groups", groupNames: otherNames.toSpliced(Math.max(NOTHING, position), NOTHING, groupName) });
  }

  /**
   * Remembers what is dragged.
   *
   * @param element The line that can be dragged.
   * @param draggedItem What it stands for.
   * @returns Nothing.
   */
  private offerDrag(element: HTMLElement, draggedItem: DraggedItem): void {

    // The event itself can only carry text, which other programs would see.
    element.addEventListener("dragstart", () => {

      // Remember it in this window.
      this.draggedItem = draggedItem;
    });
  }

  /**
   * Accepts buddies and groups that are dropped on a line.
   *
   * @param element The line.
   * @param groupName The group of the line.
   * @returns Nothing.
   */
  private acceptDrops(element: HTMLElement, groupName: string): void {

    // Without this, the browser refuses everything.
    element.addEventListener("dragover", (dragEvent) => {

      // Accept it.
      dragEvent.preventDefault();

      // Show where it goes.
      element.classList.add(DROP_CLASS);
    });

    // The mouse can go on.
    element.addEventListener("dragleave", () => element.classList.remove(DROP_CLASS));

    // Do it.
    element.addEventListener("drop", (dragEvent) => {

      // The browser would open the text as a page.
      dragEvent.preventDefault();

      // Remove the mark.
      element.classList.remove(DROP_CLASS);

      // Buddies join the group.
      if (this.draggedItem.kind === "buddy") {

        // The desk keeps everything else.
        this.context.sendCommand({ kind: "add-buddy", screenName: this.draggedItem.name, groupName });
      }

      // Groups take the place.
      if (this.draggedItem.kind === "group" && this.draggedItem.name !== groupName) {

        // Everything below goes down.
        this.moveGroup(this.draggedItem.name, this.snapshot.groupNames.indexOf(groupName));
      }

      // The drag is over.
      this.draggedItem = NOTHING_DRAGGED;
    });
  }

  /**
   * Describes the members of a group.
   *
   * @param group The group.
   * @param isRoomy Whether buddies have a second line.
   * @returns The lines.
   */
  private describeBuddies(group: BuddyGroup, isRoomy: boolean): readonly KeyedEntry[] {

    // Every buddy appears once in the list.
    return group.buddies.map((buddy) => ({
      key: `buddy/${buddy.screenName}`,
      version: JSON.stringify([buddy, group.name, isRoomy, describeSecondLine(buddy)]),
      createLine: () => this.createBuddyElement(buddy, group, isRoomy),
      refreshLine: (line) => line.setAttribute("aria-selected", String(buddy.screenName === this.selectedName)),
    }));
  }

  /**
   * Draws one buddy with everything that one can do.
   *
   * @param buddy The buddy.
   * @param group The group.
   * @param isRoomy Whether there is a second line.
   * @returns The element.
   */
  private createBuddyElement(buddy: BuddyView, group: BuddyGroup, isRoomy: boolean): HTMLElement {

    // Draw the line.
    const buddyElement = createBuddyLine(buddy, isRoomy);

    // One click selects.
    buddyElement.addEventListener("click", () => this.selectBuddy(buddyElement, buddy.screenName));

    // Two clicks open a chat.
    buddyElement.addEventListener("dblclick", () => this.open("conversation", buddy.screenName));

    // The right mouse button offers everything that one can do with a buddy.
    attachContextMenu(buddyElement, () => {

      // The menu is about this buddy.
      this.selectBuddy(buddyElement, buddy.screenName);

      // List what is possible.
      return buddy.isRoom ? this.listRoomEntries(buddy) : this.listBuddyEntries(buddy);
    });

    // The keyboard can do the same.
    buddyElement.addEventListener("keydown", (keyboardEvent) => {

      // Only one key opens the chat.
      if (keyboardEvent.key === "Enter") {

        // Open the chat.
        this.open("conversation", buddy.screenName);
      }
    });

    // Rooms have a group of their own.
    if (!buddy.isRoom) {

      // The buddy can be dragged into another group.
      this.offerDrag(buddyElement, { kind: "buddy", name: buddy.screenName });
    }

    // A buddy also stands for the group around it.
    if (group.isOwn) {

      // Accept other buddies.
      this.acceptDrops(buddyElement, group.name);
    }

    // Return the finished line.
    return buddyElement;
  }
}

/**
 * Draws the buddy list.
 *
 * @param context The window.
 * @param snapshot The state.
 * @param showMessage Shows a message box.
 * @returns The list.
 */
export function createBuddyListView(context: WindowContext, snapshot: DeskSnapshot, showMessage: (text: string) => void): BuddyListView {

  // The object remembers what is selected.
  const buddyList = new BuddyList(context, snapshot, showMessage);

  // Hide the object.
  return { content: buddyList.createContent(), update: (newSnapshot) => buddyList.update(newSnapshot), handleKey: (keyboardEvent) => buddyList.handleKey(keyboardEvent) };
}
