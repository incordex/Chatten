/**
 * The buddy list.
 */

// The controls, the drawings and the state.
import type { ArchiveView, BuddyView, DeskSnapshot } from "@chatten/desk-protocol";
import { showToast } from "../components/boxes.ts";
import { attachContextMenu } from "../components/context-menu.ts";
import { createBanner, createPictureButton } from "../components/controls.ts";
import { ADD_DRAWING, AWAY_DRAWING, DELETE_DRAWING, FOLD_DRAWING, INFO_DRAWING, MESSAGE_DRAWING, POSTAGE_DRAWING } from "../components/drawings.ts";
import { createCheckEntry, createEntry, type MenuEntry, separateEntry } from "../components/menu-list.ts";
import { createMenuBar } from "../components/menu-bar.ts";
import { createPortrait } from "../components/portrait.ts";
import { createButton, createDrawing, createElement } from "../foundation/elements.ts";
import { type KeyedEntry, KeyedList } from "../foundation/keyed-list.ts";
import { translate } from "../foundation/language.ts";
import { changeTheme, readThemeChoice } from "../foundation/theme.ts";
import { findBuddy, type WindowContext } from "../foundation/window-context.ts";
import type { WindowView } from "../foundation/window-catalog.ts";

/** The group of people who only wrote a message. */
const RECENT_GROUP = "Recent";

/** The group of everybody who is not online. */
const OFFLINE_GROUP = "Offline";

/** Groups are the first level of the tree. */
const GROUP_LEVEL = "1";

/** Buddies are the second level. */
const BUDDY_LEVEL = "2";

/** Nobody is selected. */
const NOBODY = "";

/** The number of elements in an empty list. */
const NOTHING = 0;

/** What the program says about itself. */
const ABOUT_TEXT = "Chatten 0.1.0. An IRC server knows who you are. Incordex remembers what you said. Nobody else can read it.";

/** The pages of the buddy list. */
type BuddyListTab = "online" | "setup";

/** One group with the buddies that it shows. */
interface BuddyGroup {

  /** The name. */
  readonly name: string;

  /** The numbers behind the name. */
  readonly countText: string;

  /** The buddies. */
  readonly buddies: readonly BuddyView[];
}

/** The buddy list. */
export interface BuddyListView {

  /** The elements, which stay the same. */
  readonly content: readonly Node[];

  /** Shows a new state. */
  readonly update: (snapshot: DeskSnapshot) => void;
}

/**
 * Selects the buddies of a group.
 *
 * @param buddies All buddies.
 * @param groupName The group.
 * @returns The buddies in the group.
 */
function selectGroup(buddies: readonly BuddyView[], groupName: string): readonly BuddyView[] {

  // Everybody is in at most one group.
  return buddies.filter((buddy) => buddy.groupName === groupName);
}

/**
 * Selects the buddies who are online.
 *
 * @param buddies The buddies.
 * @returns The buddies who can be reached.
 */
function selectOnline(buddies: readonly BuddyView[]): readonly BuddyView[] {

  // Somebody who is away can be reached too.
  return buddies.filter((buddy) => buddy.presence !== "offline");
}

/**
 * Selects the buddies on the list who are offline.
 *
 * @param buddies The buddies.
 * @returns The buddies who cannot be reached.
 */
function selectOffline(buddies: readonly BuddyView[]): readonly BuddyView[] {

  // People without a group have a place of their own.
  return buddies.filter((buddy) => buddy.presence === "offline" && buddy.groupName !== NOBODY);
}

/**
 * Counts the people on the list.
 *
 * @param buddies The buddies.
 * @returns The number of people with a group.
 */
function countListed(buddies: readonly BuddyView[]): number {

  // Leave out people who only wrote a message.
  return buddies.filter((buddy) => buddy.groupName !== NOBODY).length;
}

/**
 * Creates one group for each name.
 *
 * @param snapshot The state.
 * @param tab The page of the list.
 * @returns The groups.
 */
function createNamedGroups(snapshot: DeskSnapshot, tab: BuddyListTab): readonly BuddyGroup[] {

  // The first page shows only who is online.
  return snapshot.groupNames.map((name) => {

    // Collect everybody in the group.
    const members = selectGroup(snapshot.buddies, name);

    // Find out who is online.
    const onlineMembers = selectOnline(members);

    // The numbers mean "online of all".
    return { name, countText: `(${onlineMembers.length}/${members.length})`, buddies: tab === "online" ? onlineMembers : members };
  });
}

/**
 * Creates all groups of a page.
 *
 * @param snapshot The state.
 * @param tab The page of the list.
 * @returns The groups in order.
 */
function createGroups(snapshot: DeskSnapshot, tab: BuddyListTab): readonly BuddyGroup[] {

  // People without a group only wrote a message.
  const recentPeople = selectGroup(snapshot.buddies, NOBODY);

  // These groups are at the end.
  const offlineBuddies = selectOffline(snapshot.buddies);

  // The second page is only for the own groups.
  return [
    ...createNamedGroups(snapshot, tab),
    ...(recentPeople.length > NOTHING ? [{ name: RECENT_GROUP, countText: `(${recentPeople.length})`, buddies: recentPeople }] : []),
    ...(tab === "online" ? [{ name: OFFLINE_GROUP, countText: `(${offlineBuddies.length}/${countListed(snapshot.buddies)})`, buddies: offlineBuddies }] : []),
  ];
}

/**
 * Describes whether a buddy can be reached.
 *
 * @param buddy The buddy.
 * @returns The words.
 */
export function describePresence(buddy: BuddyView): string {

  // Blocked buddies always look offline.
  if (buddy.isBlocked) {

    // Say why.
    return translate("Blocked");
  }

  // Each state has its own word.
  switch (buddy.presence) {
    case "online":
      return translate("Online");
    case "away":
      return translate("Away");
    case "offline":
      return translate("Offline");
  }
}

/**
 * Explains a buddy in one text.
 *
 * @param buddy The buddy.
 * @returns The lines under the mouse.
 */
function describeBuddy(buddy: BuddyView): string {

  // Blocked people get another explanation.
  const lines = [buddy.screenName, describePresence(buddy), translate("Warning level: {level}%", { level: String(buddy.warningLevel) }), buddy.awayText];

  // Leave out a missing away message.
  return lines.join("\n").trim();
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
      return archive.waitingMessageCount > NOTHING ? translate("Saving {count} to Incordex...", { count: String(archive.waitingMessageCount) }) : translate("All saved · block {height}", { height: String(archive.blockHeight) });
  }
}

/**
 * Draws the sign for the presence of a buddy.
 *
 * @param buddy The buddy.
 * @returns A list with the sign. It is empty for people who are offline.
 */
function createPresenceSign(buddy: BuddyView): readonly HTMLElement[] {

  // Each kind of presence has its own sign.
  switch (buddy.presence) {
    case "online":
      return [createElement("span", { className: "online-sign" })];
    case "away":
      return [createDrawing(AWAY_DRAWING, "away-sign")];
    case "offline":
      return [];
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

  /** The groups that are folded. */
  private readonly foldedGroups = new Set<string>();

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

  /** The buttons that belong to the page. */
  private readonly toolbarElement = createElement("div", { className: "picture-row buddy-toolbar", identifier: "buddy-toolbar" });

  /** The line about Incordex. */
  private readonly archiveElement = createElement("span", { identifier: "archive-text" });

  /** The line about the own status. */
  private readonly ownStatusElement = createElement("span", { className: "own-status", identifier: "own-status" });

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
      createButton({ className: "own-line", identifier: "own-line", hint: translate("Change your picture") }, () => this.open("picture", NOBODY), [
        this.ownPortraitPlace,
        createElement("span", { className: "own-words" }, [this.ownNameElement, this.ownStatusElement]),
      ]),
      this.savingHint,
      createElement("div", { className: "tab-row", identifier: "tab-row" }, [this.onlineTab, this.setupTab]),
      this.listElement,
      this.toolbarElement,
      createButton({ className: "status-bar", identifier: "archive-bar", hint: translate("Your chats on Incordex") }, () => this.open(this.snapshot.archive.state === "needs-postage" ? "saving" : "postage", NOBODY), [
        createDrawing(POSTAGE_DRAWING, "status-picture"),
        this.archiveElement,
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
    this.lineList.showEntries(this.describeGroups(createGroups(snapshot, this.tab)));

    // Return to the position.
    this.listElement.scrollTop = scrollPosition;

    // Draw the fitting buttons.
    this.toolbarElement.replaceChildren(...this.createToolbar());

    // Describe Incordex.
    this.archiveElement.textContent = snapshot.phase === "reconnecting" ? translate("Connection lost. Trying again...") : describeArchive(snapshot.archive);

    // Offer help with the first coins.
    this.savingHint.hidden = snapshot.archive.state !== "needs-postage";

    // Describe the person.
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

    // The most common status is short.
    this.ownStatusElement.textContent = `${awayText === NOBODY ? translate("Online") : translate("Away: {text}", { text: awayText })}${warningText}`;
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
          createEntry(translate("Sign Off"), () => this.context.sendCommand({ kind: "sign-off" })),
          createEntry(translate("Quit Chatten"), this.context.quitProgram),
        ],
      },
      {
        label: translate("People"),
        createEntries: () => [
          createEntry(translate("Send Instant Message"), () => this.openForSelection("conversation")),
          createEntry(translate("Get Buddy Info"), () => this.openForSelection("buddy-info")),
          createEntry(translate("Send Postage"), () => this.openForSelection("postage")),
          createEntry(translate("Add a Buddy..."), () => this.open("add-buddy", NOBODY)),
        ],
      },
      {
        label: translate("View"),
        createEntries: () => [
          createCheckEntry(translate("Light Theme"), readThemeChoice() === "light", () => changeTheme("light")),
          createCheckEntry(translate("Dark Theme"), readThemeChoice() === "dark", () => changeTheme("dark")),
          createCheckEntry(translate("Theme of the System"), readThemeChoice() === "system", () => changeTheme("system")),
        ],
      },
      { label: translate("Help"), createEntries: () => [createEntry(translate("About Chatten"), () => this.showMessage(translate(ABOUT_TEXT)))] },
    ]);
  }

  /**
   * Creates the buttons of the current page.
   *
   * @returns The buttons.
   */
  private createToolbar(): readonly HTMLElement[] {

    // The second page changes the list.
    if (this.tab === "setup") {

      // Add and delete.
      return [
        createPictureButton("add-buddy-button", translate("Add"), ADD_DRAWING, () => this.open("add-buddy", NOBODY)),
        createPictureButton("delete-buddy-button", translate("Delete"), DELETE_DRAWING, () => this.removeSelection()),
      ];
    }

    // The first page is for talking.
    return [
      createPictureButton("message-button", translate("IM"), MESSAGE_DRAWING, () => this.openForSelection("conversation")),
      createPictureButton("info-button", translate("Info"), INFO_DRAWING, () => this.openForSelection("buddy-info")),
      createPictureButton("away-button", this.snapshot.self.awayText === NOBODY ? translate("Away") : translate("I'm Back"), AWAY_DRAWING, () => this.changeAway()),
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

    // The host shows an open window again.
    this.context.openWindow({ view, screenName });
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

    // People from outside of the list cannot be removed from it.
    if (buddy.isPresent && buddy.value.groupName !== NOBODY) {

      // Remove the buddy.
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
    const { screenName, groupName, isBlocked } = buddy;

    // Somebody who is not on the list can come onto it.
    const isListed = groupName !== NOBODY;

    // The most common line comes first.
    return [
      createEntry(translate("Send Instant Message"), () => this.open("conversation", screenName)),
      createEntry(translate("Get Buddy Info"), () => this.open("buddy-info", screenName)),
      createEntry(translate("Send Postage..."), () => this.open("postage", screenName)),
      separateEntry(createEntry(isListed ? translate("Move to Group...") : translate("Add to Buddy List..."), () => this.open("add-buddy", screenName))),
      ...(isListed ? [createEntry(translate("Remove from List"), () => this.removeBuddy(buddy))] : []),
      separateEntry(createEntry(isBlocked ? translate("Unblock") : translate("Block"), () => this.changeBlock(buddy))),
    ];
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
   * Folds or unfolds a group.
   *
   * @param groupName The group.
   * @returns Nothing.
   */
  private toggleGroup(groupName: string): void {

    // The set reports whether the group was folded.
    if (!this.foldedGroups.delete(groupName)) {

      // Fold it.
      this.foldedGroups.add(groupName);
    }

    // Draw the list again.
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
   * @returns The lines.
   */
  private describeGroups(groups: readonly BuddyGroup[]): readonly KeyedEntry[] {

    // The members follow their group.
    return groups.flatMap((group) => [this.describeGroup(group), ...(this.foldedGroups.has(group.name) ? [] : this.describeBuddies(group))]);
  }

  /**
   * Describes the line of a group.
   *
   * @param group The group.
   * @returns The line.
   */
  private describeGroup(group: BuddyGroup): KeyedEntry {

    // Folded groups show only their name.
    const isFolded = this.foldedGroups.has(group.name);

    // The line stays the same until one of these changes.
    return { key: `group/${group.name}`, version: `${group.countText}/${isFolded}`, createLine: () => this.createGroupLine(group, isFolded), refreshLine: keepLine };
  }

  /**
   * Draws the line of a group.
   *
   * @param group The group.
   * @param isFolded Whether its members are hidden.
   * @returns The line.
   */
  private createGroupLine(group: BuddyGroup, isFolded: boolean): HTMLElement {

    // One click folds the group.
    return createButton({ className: "group-label", attributes: { role: "treeitem", "aria-level": GROUP_LEVEL, "aria-expanded": String(!isFolded), "data-group": group.name } }, () => this.toggleGroup(group.name), [
      createDrawing(FOLD_DRAWING, "fold-picture"),
      createElement("span", { text: `${translate(group.name)} ${group.countText}` }),
    ]);
  }

  /**
   * Describes the members of a group.
   *
   * @param group The group.
   * @returns The lines.
   */
  private describeBuddies(group: BuddyGroup): readonly KeyedEntry[] {

    // Every buddy appears once in the list.
    return group.buddies.map((buddy) => ({
      key: `buddy/${buddy.screenName}`,
      version: JSON.stringify([buddy, group.name]),
      createLine: () => this.createBuddyElement(buddy),
      refreshLine: (line) => line.setAttribute("aria-selected", String(buddy.screenName === this.selectedName)),
    }));
  }

  /**
   * Draws one buddy.
   *
   * @param buddy The buddy.
   * @returns The element.
   */
  private createBuddyElement(buddy: BuddyView): HTMLElement {

    // The sign sits on the edge of the picture.
    const portrait = createElement("span", { className: "buddy-portrait-place" }, [createPortrait(buddy.screenName, buddy.pictureName, "buddy-portrait"), ...createPresenceSign(buddy)]);

    // The line can be selected.
    const buddyElement = createElement(
      "div",
      {
        className: `buddy buddy-${buddy.presence}`,
        hint: describeBuddy(buddy),
        attributes: { role: "treeitem", tabindex: "0", "aria-level": BUDDY_LEVEL, "data-screen-name": buddy.screenName },
      },
      [portrait, createElement("span", { className: "buddy-words", text: buddy.isBlocked ? translate("{name} (blocked)", { name: buddy.screenName }) : buddy.screenName })],
    );

    // One click selects.
    buddyElement.addEventListener("click", () => this.selectBuddy(buddyElement, buddy.screenName));

    // Two clicks open a chat.
    buddyElement.addEventListener("dblclick", () => this.open("conversation", buddy.screenName));

    // The right mouse button offers everything that one can do with a buddy.
    attachContextMenu(buddyElement, () => {

      // The menu is about this buddy.
      this.selectBuddy(buddyElement, buddy.screenName);

      // List what is possible.
      return this.listBuddyEntries(buddy);
    });

    // The keyboard can do the same.
    buddyElement.addEventListener("keydown", (keyboardEvent) => {

      // Only one key opens the chat.
      if (keyboardEvent.key === "Enter") {

        // Open the chat.
        this.open("conversation", buddy.screenName);
      }
    });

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
  return { content: buddyList.createContent(), update: (newSnapshot) => buddyList.update(newSnapshot) };
}
