/**
 * The buddy list.
 */

// The controls, the drawings and the state.
import type { ArchiveView, BuddyView, DeskSnapshot } from "@chatten/desk-protocol";
import { createBanner, createPictureButton } from "../components/controls.ts";
import { ADD_DRAWING, AWAY_DRAWING, DELETE_DRAWING, FOLD_DRAWING, INFO_DRAWING, MESSAGE_DRAWING, POSTAGE_DRAWING } from "../components/drawings.ts";
import { createMenuBar } from "../components/menu-bar.ts";
import { createPortrait } from "../components/portrait.ts";
import { createButton, createDrawing, createElement } from "../foundation/elements.ts";
import { changeTheme } from "../foundation/theme.ts";
import type { WindowContext } from "../foundation/window-context.ts";
import type { WindowView } from "../foundation/window-catalog.ts";

/** The group of people who only wrote a message. */
const RECENT_GROUP = "Recent";

/** The group of everybody who is not online. */
const OFFLINE_GROUP = "Offline";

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
 * Explains a buddy in one text.
 *
 * @param buddy The buddy.
 * @returns The lines under the mouse.
 */
function describeBuddy(buddy: BuddyView): string {

  // Blocked people get another explanation.
  const lines = [buddy.screenName, buddy.isBlocked ? "Blocked" : `Status: ${buddy.presence}`, `Warning level: ${buddy.warningLevel}%`, buddy.awayText];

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
      return "Looking for Incordex...";
    case "unreachable":
      return "Incordex node not reachable";
    case "needs-postage":
      return "Out of postage";
    case "building-cabinet":
      return "Building your cabinet...";
    case "ready":
      return archive.waitingMessageCount > NOTHING ? `Saving ${archive.waitingMessageCount} to Incordex...` : `All saved · block ${archive.blockHeight}`;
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
  private readonly listElement = createElement("div", { className: "buddy-tree", identifier: "buddy-tree", attributes: { role: "tree", "aria-label": "Buddies" } });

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
    createElement("span", { className: "hint-words", text: "Your chats are not saved yet." }, [createElement("strong", { text: "Get postage" })]),
  ]);

  /** The first tab. */
  private readonly onlineTab = createButton({ className: "tab", identifier: "online-tab", text: "Online" }, () => this.selectTab("online"));

  /** The second tab. */
  private readonly setupTab = createButton({ className: "tab", identifier: "setup-tab", text: "List Setup" }, () => this.selectTab("setup"));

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
      createButton({ className: "own-line", identifier: "own-line", hint: "Change your picture" }, () => this.open("picture", NOBODY), [
        this.ownPortraitPlace,
        createElement("span", { className: "own-words" }, [this.ownNameElement, this.ownStatusElement]),
      ]),
      this.savingHint,
      createElement("div", { className: "tab-row", identifier: "tab-row" }, [this.onlineTab, this.setupTab]),
      this.listElement,
      this.toolbarElement,
      createButton({ className: "status-bar", identifier: "archive-bar", hint: "Your chats on Incordex" }, () => this.open(this.snapshot.archive.state === "needs-postage" ? "saving" : "postage", NOBODY), [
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
    this.listElement.replaceChildren(...this.createGroupElements(createGroups(snapshot, this.tab)));

    // Return to the position.
    this.listElement.scrollTop = scrollPosition;

    // Draw the fitting buttons.
    this.toolbarElement.replaceChildren(...this.createToolbar());

    // Describe Incordex.
    this.archiveElement.textContent = snapshot.phase === "reconnecting" ? "Connection lost. Trying again..." : describeArchive(snapshot.archive);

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
    this.ownStatusElement.textContent = `${awayText === NOBODY ? "Online" : `Away: ${awayText}`}${warningText}`;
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
        label: "My Chatten",
        entries: [
          { label: "Away Message...", handleClick: () => this.open("away", NOBODY) },
          { label: "Buddy Picture...", handleClick: () => this.open("picture", NOBODY) },
          { label: "Edit Profile...", handleClick: () => this.open("profile", NOBODY) },
          { label: "Recovery Words...", handleClick: () => this.open("recovery-words", NOBODY) },
          { label: "Postage...", handleClick: () => this.open("postage", NOBODY) },
          { label: "Sign Off", handleClick: () => this.context.sendCommand({ kind: "sign-off" }) },
          { label: "Quit Chatten", handleClick: this.context.quitProgram },
        ],
      },
      {
        label: "People",
        entries: [
          { label: "Send Instant Message", handleClick: () => this.openForSelection("conversation") },
          { label: "Get Buddy Info", handleClick: () => this.openForSelection("buddy-info") },
          { label: "Send Postage", handleClick: () => this.openForSelection("postage") },
          { label: "Add a Buddy...", handleClick: () => this.open("add-buddy", NOBODY) },
        ],
      },
      {
        label: "View",
        entries: [
          { label: "Light Theme", handleClick: () => changeTheme("light") },
          { label: "Dark Theme", handleClick: () => changeTheme("dark") },
          { label: "Theme of the System", handleClick: () => changeTheme("system") },
        ],
      },
      { label: "Help", entries: [{ label: "About Chatten", handleClick: () => this.showMessage(ABOUT_TEXT) }] },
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
        createPictureButton("add-buddy-button", "Add", ADD_DRAWING, () => this.open("add-buddy", NOBODY)),
        createPictureButton("delete-buddy-button", "Delete", DELETE_DRAWING, () => this.removeSelection()),
      ];
    }

    // The first page is for talking.
    return [
      createPictureButton("message-button", "IM", MESSAGE_DRAWING, () => this.openForSelection("conversation")),
      createPictureButton("info-button", "Info", INFO_DRAWING, () => this.openForSelection("buddy-info")),
      createPictureButton("away-button", this.snapshot.self.awayText === NOBODY ? "Away" : "I'm Back", AWAY_DRAWING, () => this.changeAway()),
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
      this.showMessage("Please select a buddy first.");
    } else {

      // Open the window.
      this.open(view, this.selectedName);
    }
  }

  /**
   * Takes the selected buddy off the list.
   *
   * @returns Nothing.
   */
  private removeSelection(): void {

    // The person may have selected nobody.
    if (this.selectedName !== NOBODY) {

      // The chat itself stays.
      this.context.sendCommand({ kind: "remove-buddy", screenName: this.selectedName });
    }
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
   * Draws all groups.
   *
   * @param groups The groups.
   * @returns The elements.
   */
  private createGroupElements(groups: readonly BuddyGroup[]): readonly HTMLElement[] {

    // Keep the order.
    return groups.map((group) => this.createGroupElement(group));
  }

  /**
   * Draws one group.
   *
   * @param group The group.
   * @returns The element.
   */
  private createGroupElement(group: BuddyGroup): HTMLElement {

    // Folded groups show only their name.
    const isFolded = this.foldedGroups.has(group.name);

    // A click on the name folds the group.
    const groupLabel = createButton({ className: "group-label", attributes: { "aria-expanded": String(!isFolded) } }, () => this.toggleGroup(group.name), [
      createDrawing(FOLD_DRAWING, "fold-picture"),
      createElement("span", { text: `${group.name} ${group.countText}` }),
    ]);

    // Combine the name with the buddies.
    return createElement("div", { className: "buddy-group", attributes: { role: "group", "data-group": group.name } }, [groupLabel, ...(isFolded ? [] : this.createBuddyElements(group.buddies))]);
  }

  /**
   * Draws buddies.
   *
   * @param buddies The buddies.
   * @returns The elements.
   */
  private createBuddyElements(buddies: readonly BuddyView[]): readonly HTMLElement[] {

    // Keep the order.
    return buddies.map((buddy) => this.createBuddyElement(buddy));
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
        attributes: { role: "treeitem", tabindex: "0", "data-screen-name": buddy.screenName, "aria-selected": String(buddy.screenName === this.selectedName) },
      },
      [portrait, createElement("span", { className: "buddy-words", text: buddy.isBlocked ? `${buddy.screenName} (blocked)` : buddy.screenName })],
    );

    // One click selects.
    buddyElement.addEventListener("click", () => this.selectBuddy(buddyElement, buddy.screenName));

    // Two clicks open a chat.
    buddyElement.addEventListener("dblclick", () => this.open("conversation", buddy.screenName));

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
