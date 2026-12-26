/**
 * The window for a new chat room, and the window with the people of a room.
 */

// The controls and the state.
import type { BuddyView, DeskEvent, DeskSnapshot, RoomMemberView } from "@chatten/desk-protocol";
import { MAXIMUM_ROOM_TITLE_LENGTH } from "@chatten/messages";
import type { Optional } from "@incordex/primitives";
import { askFirst } from "../components/boxes.ts";
import { describePresence, selectSitting } from "../components/buddy-line.ts";
import { createButtonRow, createLabelledField, createParagraph, createTextButton } from "../components/controls.ts";
import { createPortrait } from "../components/portrait.ts";
import { createWindowFrame, type WindowFrame } from "../components/window-frame.ts";
import { nameBuddy } from "../foundation/buddy-names.ts";
import { createElement } from "../foundation/elements.ts";
import { translate } from "../foundation/language.ts";
import { findBuddy, type OpenWindow, type WindowContext } from "../foundation/window-context.ts";

/** A window without a room makes a new one. */
const NO_ROOM = "";

/** The number of elements in an empty list. */
const NOTHING = 0;

/**
 * Asks before the person leaves a room.
 *
 * @param context The window.
 * @param room The room.
 * @returns Nothing.
 */
export function askLeaving(context: WindowContext, room: BuddyView): void {

  // Say what stays and what does not.
  askFirst(translate("Leave {name}? You keep what was written so far, and nothing new arrives. Somebody has to invite you again if you want to come back.", { name: nameBuddy(room) }), translate("Leave"), () =>
    context.sendCommand({ kind: "leave-room", screenName: room.screenName }),
  );
}

/**
 * Tells whether somebody sits in a room.
 *
 * @param room The room, or an absent value for a new one.
 * @param screenName The person.
 * @returns True for members who have not left.
 */
function isInside(room: Optional<BuddyView>, screenName: string): boolean {

  // Nobody sits in a new room.
  return room.isPresent && selectSitting(room.value.members).some((member) => member.screenName.toLowerCase() === screenName.toLowerCase());
}

/**
 * Selects the buddies who can be invited.
 *
 * @param buddies The buddies and the rooms.
 * @param room The room, or an absent value for a new one.
 * @returns The buddies whose keys are known.
 */
function selectGuests(buddies: readonly BuddyView[], room: Optional<BuddyView>): readonly BuddyView[] {

  // Without a key, nobody could read the messages of the other one.
  return buddies.filter((buddy) => !buddy.isRoom && !buddy.isRequest && !buddy.isBlocked && buddy.hasKey && !buddy.hasNewKey && !isInside(room, buddy.screenName));
}

/**
 * Draws the boxes for the guests.
 *
 * @param guests The buddies.
 * @returns One line for everybody.
 */
function createGuestRows(guests: readonly BuddyView[]): readonly HTMLElement[] {

  // The whole line can be clicked.
  return guests.map((guest) =>
    createElement("label", { className: "check-row guest-row" }, [
      createElement("input", { className: "check-box", attributes: { type: "checkbox", name: "guest", value: guest.screenName } }),
      createPortrait(guest.screenName, guest.pictureName, "buddy-portrait"),
      createElement("span", { text: nameBuddy(guest) }),
    ]),
  );
}

/**
 * Sorts guests by name.
 *
 * @param guests The buddies.
 * @returns The buddies in the order of the alphabet.
 */
function sortGuests(guests: readonly BuddyView[]): readonly BuddyView[] {

  // The language of the person decides about special letters.
  return guests.toSorted((leftGuest, rightGuest) => nameBuddy(leftGuest).localeCompare(nameBuddy(rightGuest)));
}

/**
 * Draws the list of guests.
 *
 * @param guests The buddies.
 * @returns The list, or an explanation when there is nobody.
 */
function createGuestList(guests: readonly BuddyView[]): HTMLElement {

  // An empty list would look broken.
  return guests.length === NOTHING
    ? createParagraph(translate("There is nobody to invite. You can invite buddies as soon as you have met them online."))
    : createElement("div", { className: "guest-list", identifier: "guest-list", attributes: { role: "group", "aria-label": translate("Invite") } }, createGuestRows(sortGuests(guests)));
}

/**
 * Lists the chosen guests.
 *
 * @param guestList The list.
 * @returns The screen names.
 */
function listChosenGuests(guestList: HTMLElement): readonly string[] {

  // The boxes know the names.
  return Array.from(guestList.querySelectorAll<HTMLInputElement>("input:checked"), (guestBox) => guestBox.value);
}

/**
 * Draws the members of a room.
 *
 * @param members The members.
 * @returns One line for everybody.
 */
function createMemberRows(members: readonly RoomMemberView[]): readonly HTMLElement[] {

  // The picture and the name are the ones of the buddy list.
  return members.map((member) =>
    createElement("li", { className: "check-row member-row", attributes: { "data-member": member.screenName } }, [
      createPortrait(member.screenName, member.pictureName, "buddy-portrait"),
      createElement("span", { className: "member-name", text: member.shownName }),
      createElement("span", { className: "small-text", text: describePresence({ presence: member.presence, isBlocked: false }) }),
    ]),
  );
}

/**
 * Lets the button react to the boxes.
 *
 * @param button The button.
 * @param guestList The list.
 * @returns Nothing.
 */
function needGuests(button: HTMLButtonElement, guestList: HTMLElement): void {

  // Nobody is chosen yet.
  button.disabled = true;

  // Every click can change that.
  guestList.addEventListener("change", () => {

    // One guest is enough.
    button.disabled = listChosenGuests(guestList).length === NOTHING;
  });
}

/**
 * Draws the content for a new room.
 *
 * @param context The window.
 * @param frame The place for the content.
 * @param snapshot The state.
 * @returns Nothing.
 */
function drawNewRoom(context: WindowContext, frame: WindowFrame, snapshot: DeskSnapshot): void {

  // Everybody sees the title.
  const titleField = createLabelledField({ identifier: "room-title", label: translate("Name of the room"), type: "text", value: "" });

  // Long titles would not fit anywhere.
  titleField.input.maxLength = MAXIMUM_ROOM_TITLE_LENGTH;

  // There is no room yet.
  const guestList = createGuestList(selectGuests(snapshot.buddies, { isPresent: false }));

  // The desk opens the window of the room.
  const openButton = createTextButton("open-room-button", translate("Open Room"), () => {

    // Send the title and the guests.
    context.sendCommand({ kind: "open-room", title: titleField.input.value, screenNames: listChosenGuests(guestList) });

    // Nothing else to do here.
    context.closeWindow();
  });

  // A room for one person makes no sense.
  needGuests(openButton, guestList);

  // Combine everything.
  frame.replaceContent([
    titleField.element,
    createElement("h2", { className: "part-title", text: translate("Invite") }),
    guestList,
    createElement("p", { className: "small-text", text: translate("Everybody in the room can read everything, and can invite others. Each message is paid once by its writer.") }),
    createButtonRow([openButton, createTextButton("cancel-button", translate("Cancel"), context.closeWindow)]),
  ]);

  // Start with the title.
  titleField.input.focus();
}

/**
 * Draws the content for the people of a room.
 *
 * @param context The window.
 * @param frame The place for the content.
 * @param snapshot The state.
 * @param room The room.
 * @returns The list of members, which changes later.
 */
function drawMembers(context: WindowContext, frame: WindowFrame, snapshot: DeskSnapshot, room: BuddyView): HTMLElement {

  // The list is filled with every state.
  const memberList = createElement("ul", { className: "guest-list member-list", identifier: "member-list" });

  // Offer everybody who is not here yet.
  const guestList = createGuestList(selectGuests(snapshot.buddies, { isPresent: true, value: room }));

  // The desk seals the invitations.
  const inviteButton = createTextButton("invite-button", translate("Invite"), () => {

    // Send the names.
    context.sendCommand({ kind: "invite", screenName: room.screenName, screenNames: listChosenGuests(guestList) });

    // The room shows who was invited.
    context.closeWindow();
  });

  // Nobody is chosen yet.
  needGuests(inviteButton, guestList);

  // Combine everything.
  frame.replaceContent([
    memberList,
    createElement("h2", { className: "part-title", text: translate("Invite") }),
    guestList,
    createElement("p", { className: "small-text", text: translate("New people can also read what was written before.") }),
    createButtonRow([inviteButton, createTextButton("leave-room-button", translate("Leave Room..."), () => askLeaving(context, room)), createTextButton("close-room-button", translate("Close"), context.closeWindow)]),
  ]);

  // The caller fills it.
  return memberList;
}

/**
 * Opens the window for a new room, or for the people of a room.
 *
 * @param context The window.
 * @returns The open window.
 */
export function openRoomWindow(context: WindowContext): OpenWindow {

  // Draw the frame.
  const frame = createWindowFrame(context, true);

  // Name the window.
  frame.changeTitle(translate(context.screenName === NO_ROOM ? "New Chat Room" : "People in This Room"));

  // The members, as soon as they are drawn.
  const drawnLists: HTMLElement[] = [];

  /**
   * Shows a state. Boxes that were clicked stay as they are.
   *
   * @param snapshot The state.
   * @returns Nothing.
   */
  function showSnapshot(snapshot: DeskSnapshot): void {

    // Look for the room.
    const room = findBuddy(snapshot, context.screenName);

    // The first state draws everything.
    if (drawnLists.length === NOTHING) {

      // Each of the two windows has its own content.
      if (room.isPresent) {

        // Keep the list for later states.
        drawnLists.push(drawMembers(context, frame, snapshot, room.value));
      } else {

        // This list never changes.
        drawnLists.push(createElement("ul", {}));

        // Ask for the title and the guests.
        drawNewRoom(context, frame, snapshot);
      }
    }

    // People come and go.
    if (room.isPresent) {

      // Draw only the members again.
      showMembers(drawnLists, room.value.members);
    }

    // Nothing can be done in a room after leaving it.
    if (room.isPresent && room.value.hasLeftRoom) {

      // The chat stays open.
      context.closeWindow();
    }
  }

  // Other events belong to other windows.
  return {
    handleEvent: (event: DeskEvent) => {

      // Only the state matters.
      if (event.kind === "snapshot") {

        // Show it.
        showSnapshot(event.snapshot);
      }
    },
  };
}

/**
 * Shows the members in their list.
 *
 * @param memberLists The list. It is the only element.
 * @param members The members.
 * @returns Nothing.
 */
function showMembers(memberLists: readonly HTMLElement[], members: readonly RoomMemberView[]): void {

  // People who have left are not here any more.
  memberLists.forEach((memberList) => memberList.replaceChildren(...createMemberRows(selectSitting(members))));
}
