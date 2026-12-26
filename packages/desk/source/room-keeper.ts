/**
 * Opens chat rooms, joins them, leaves them, and keeps the keys of the people inside.
 */

// The state, the facts of messages and the keys.
import type { RoomSeat, StoredContact } from "@chatten/account-store";
import type { TextValues } from "@chatten/desk-protocol";
import type { KeyCard } from "@chatten/identity";
import { normalizeScreenName } from "@chatten/irc-client";
import {
  type ChatMessage,
  cleanRoomTitle,
  createChatMessage,
  createRoomSecret,
  encodeInvitation,
  encodeRoomFacts,
  type InvitationFacts,
  MAXIMUM_ROOM_MEMBER_COUNT,
  ORDINARY_PARTS,
  PLAIN_STYLE,
  readInvitation,
  type RoomFacts,
  type RoomMember,
} from "@chatten/messages";
import { nameRoom } from "@chatten/sealing";
import { ABSENT, convertHexadecimalToBytes, createPresent, findFirst, type Optional } from "@incordex/primitives";
import type { ContactBook } from "./contact-book.ts";
import { addSeats, changeRoom, changeSeat, createMember, createSeats, findSeat, leaveOutOwnSeat, listMembers, selectRooms } from "./rooms.ts";

/** The person at this computer is a member too. */
const OWN_PLACE = 1;

/** The number of elements in an empty list. */
const EMPTY_LENGTH = 0;

/** The first page of a lane. */
const FIRST_PAGE = 0;

/**
 * Collects the names of everybody who would sit in a room.
 *
 * @param seats The seats.
 * @param guests The new people.
 * @returns The names in lower case.
 */
function addAllNames(seats: readonly RoomSeat[], guests: readonly RoomMember[]): ReadonlySet<string> {

  // Somebody can be invited again.
  return new Set([...seats, ...guests].map((member) => normalizeScreenName(member.screenName)));
}

/** What rooms need from the account. */
export interface RoomHost {

  /** Keeps a message and sends it, to a buddy or into a room. */
  readonly deliverMessage: (screenName: string, message: ChatMessage) => void;

  /** Something needs the attention of the person. */
  readonly handleNotice: (text: string, values: TextValues) => void;
}

/** Keeps the chat rooms of one person. */
export class RoomKeeper {

  /** The own screen name. */
  private readonly screenName: string;

  /** The own key card. */
  private readonly ownCard: KeyCard;

  /** The people, the rooms and the messages. */
  private readonly contactBook: ContactBook;

  /** The account. */
  private readonly host: RoomHost;

  /**
   * Prepares the rooms.
   *
   * @param screenName The own screen name.
   * @param ownCard The own key card.
   * @param contactBook The people, the rooms and the messages.
   * @param host The account.
   */
  constructor(screenName: string, ownCard: KeyCard, contactBook: ContactBook, host: RoomHost) {

    // Keep the name for invitations.
    this.screenName = screenName;

    // Keep the card for invitations.
    this.ownCard = ownCard;

    // Keep the book.
    this.contactBook = contactBook;

    // Keep the account.
    this.host = host;
  }

  /**
   * Opens a chat room, and invites buddies.
   *
   * @param title The title as typed.
   * @param screenNames The buddies.
   * @returns The name of the room, or an absent value when nobody can be invited.
   */
  openRoom(title: string, screenNames: readonly string[]): Optional<string> {

    // Find everybody whose key is known.
    const guests = this.findGuests(screenNames);

    // A room for one person makes no sense.
    if (guests.length === EMPTY_LENGTH || guests.length > MAXIMUM_ROOM_MEMBER_COUNT - OWN_PLACE) {

      // Explain it.
      this.host.handleNotice("Choose between 1 and {count} buddies whom you have already met online.", { count: String(MAXIMUM_ROOM_MEMBER_COUNT - OWN_PLACE) });

      // Open nothing.
      return ABSENT;
    }

    // The secret makes the room.
    const secret = createRoomSecret();

    // The name grows from the secret.
    const roomName = nameRoom(convertHexadecimalToBytes(secret));

    // Put the room on the list.
    this.enterRoom(roomName, { title: cleanRoomTitle(title), secret, members: guests });

    // This is the first line in the room.
    this.sendRoomFacts(roomName, { incident: "opened", members: guests });

    // Everybody gets the secret in the own chat.
    this.sendInvitations(roomName, guests);

    // The window can open now.
    return createPresent(roomName);
  }

  /**
   * Invites more buddies into a room. They can also read what was written before.
   *
   * @param roomName The room.
   * @param screenNames The buddies.
   * @returns Nothing.
   */
  inviteToRoom(roomName: string, screenNames: readonly string[]): void {

    // Look for the room.
    const contact = this.contactBook.findContact(roomName);

    // The window offers it only inside of a room.
    if (contact.isPresent && contact.value.room.isPresent && !contact.value.room.value.hasLeft) {

      // Find everybody whose key is known.
      const guests = this.findGuests(screenNames);

      // Seats of people who have left are kept, so they count as well.
      const { seats } = contact.value.room.value;

      // The limit protects everybody from too much work.
      if (guests.length === EMPTY_LENGTH || addSeats(seats, createSeats(guests)).length < addAllNames(seats, guests).size) {

        // Explain it.
        this.host.handleNotice("A chat room can have up to {count} people, and you can only invite buddies whom you have already met online.", { count: String(MAXIMUM_ROOM_MEMBER_COUNT) });
      } else {

        // Tell the room first, because the invitations list all members.
        this.sendRoomFacts(roomName, { incident: "invited", members: guests });

        // Send the secret.
        this.sendInvitations(roomName, guests);
      }
    }
  }

  /**
   * Accepts an invitation into a room.
   *
   * @param screenName The buddy who has invited the person.
   * @param identifier The message with the invitation.
   * @returns The name of the room, or an absent value when there is no such invitation.
   */
  joinRoom(screenName: string, identifier: string): Optional<string> {

    // Find the chat.
    const contact = this.contactBook.findContact(screenName);

    // Find the message.
    const storedMessage = contact.isPresent ? findFirst(contact.value.messages, (candidate) => candidate.message.identifier === identifier) : ABSENT;

    // Read the invitation.
    const invitation = storedMessage.isPresent ? readInvitation(storedMessage.value.message) : ABSENT;

    // The window shows the button only below an invitation.
    if (!invitation.isPresent) {

      // Open nothing.
      return ABSENT;
    }

    // The name grows from the secret, so an invitation cannot lead into another room.
    const roomName = nameRoom(convertHexadecimalToBytes(invitation.value.secret));

    // A second click only opens the window.
    if (!this.isInRoom(roomName)) {

      // Put the room on the list.
      this.enterRoom(roomName, invitation.value);

      // Everybody sees it.
      this.sendRoomFacts(roomName, { incident: "joined", members: [] });
    }

    // The window can open now.
    return createPresent(roomName);
  }

  /**
   * Leaves a room. The messages stay readable.
   *
   * @param roomName The room.
   * @returns Nothing.
   */
  leaveRoom(roomName: string): void {

    // Nobody can leave twice.
    if (this.isInRoom(roomName)) {

      // This also marks the room as left.
      this.sendRoomFacts(roomName, { incident: "left", members: [] });

      // An unfinished message has no receiver any more.
      this.contactBook.changeContactInDiary(roomName, (contact) => ({ ...contact, draft: "", isFavorite: false }));
    }
  }

  /**
   * Tells whether the person sits in a room.
   *
   * @param roomName The room.
   * @returns False for unknown rooms, and after leaving.
   */
  isInRoom(roomName: string): boolean {

    // Look for the room.
    const contact = this.contactBook.findContact(roomName);

    // Buddies are no rooms.
    return contact.isPresent && contact.value.room.isPresent && !contact.value.room.value.hasLeft;
  }

  /**
   * Finds the buddies who can be invited.
   *
   * @param screenNames The names.
   * @returns Everybody whose key is known and not in doubt.
   */
  private findGuests(screenNames: readonly string[]): readonly RoomMember[] {

    // Without a key, nobody could read the messages of the other one.
    return screenNames.flatMap((screenName) => {

      // Look into the book.
      const contact = this.contactBook.findContact(screenName);

      // Leave out everybody else.
      return contact.isPresent && contact.value.card.isPresent && !contact.value.offeredCard.isPresent && !contact.value.isBlocked ? [createMember(contact.value.screenName, contact.value.card.value)] : [];
    });
  }

  /**
   * Puts a room on the list, or goes back into one.
   *
   * @param roomName The room.
   * @param invitation What the invitation says.
   * @returns Nothing.
   */
  private enterRoom(roomName: string, invitation: InvitationFacts): void {

    // A buddy keeps the key that the person knows, whatever the invitation says.
    const seats = this.trustKnownCards(leaveOutOwnSeat(createSeats(invitation.members), this.ownCard));

    // Other computers of the person learn it.
    this.contactBook.changeContactInDiary(roomName, (contact) =>
      contact.room.isPresent
        ? changeRoom(contact, (room) => ({ ...room, hasLeft: false, seats: addSeats(room.seats, seats) }))
        : { ...contact, room: createPresent({ title: invitation.title, secret: invitation.secret, hasLeft: false, seats: addSeats([], seats) }) },
    );
  }

  /**
   * Replaces the cards of buddies with those that the person has seen from them.
   *
   * @param seats The seats from an invitation.
   * @returns The seats with trusted cards. Cards of strangers stay as they are.
   */
  private trustKnownCards(seats: readonly RoomSeat[]): readonly RoomSeat[] {

    // Everybody is looked up alone.
    return seats.map((seat) => {

      // Look into the book.
      const contact = this.contactBook.findContact(seat.screenName);

      // The inviting person could name a wrong key.
      return contact.isPresent && contact.value.card.isPresent ? { ...seat, card: contact.value.card.value } : seat;
    });
  }

  /**
   * Tells everybody in a room what has happened.
   *
   * @param roomName The room.
   * @param facts What has happened.
   * @returns Nothing.
   */
  private sendRoomFacts(roomName: string, facts: RoomFacts): void {

    // It stays on Incordex like every other message, so that later members see it too.
    this.host.deliverMessage(roomName, createChatMessage("", PLAIN_STYLE, { ...ORDINARY_PARTS, kind: "room", details: encodeRoomFacts(facts) }));
  }

  /**
   * Sends the secret of a room to buddies.
   *
   * @param roomName The room.
   * @param guests The buddies.
   * @returns Nothing.
   */
  private sendInvitations(roomName: string, guests: readonly RoomMember[]): void {

    // Look for the room.
    const contact = this.contactBook.findContact(roomName);

    // It was put on the list a moment ago.
    if (contact.isPresent && contact.value.room.isPresent) {

      // Read what the guests need.
      const { title, secret, seats } = contact.value.room.value;

      // Everybody gets the same invitation.
      const details = encodeInvitation({ title, secret, members: [createMember(this.screenName, this.ownCard), ...listMembers(seats)] });

      // Send all of them.
      this.deliverInvitations(guests, details);
    }
  }

  /**
   * Sends the same invitation to several buddies.
   *
   * @param guests The buddies.
   * @param details The invitation.
   * @returns Nothing.
   */
  private deliverInvitations(guests: readonly RoomMember[], details: string): void {

    // The chats of two are sealed for exactly these two.
    guests.forEach((guest) => this.host.deliverMessage(guest.screenName, createChatMessage("", PLAIN_STYLE, { ...ORDINARY_PARTS, kind: "invitation", details })));
  }

  /**
   * Gives somebody the new key in all chat rooms.
   *
   * @param screenName The person whose new key is trusted now.
   * @returns Nothing.
   */
  replaceSeatCards(screenName: string): void {

    // Look for the new key.
    const contact = this.contactBook.findContact(screenName);

    // Without a new key, nothing changes.
    if (contact.isPresent && contact.value.offeredCard.isPresent) {

      // Take the key out of the optional.
      const card = contact.value.offeredCard.value;

      // Change every room.
      this.changeCardEverywhere(screenName, card);
    }
  }

  /**
   * Changes the key of somebody in all rooms.
   *
   * @param screenName The person.
   * @param card The new key card.
   * @returns Nothing.
   */
  private changeCardEverywhere(screenName: string, card: KeyCard): void {

    // The rooms do not depend on each other.
    selectRooms(this.contactBook.readState().contacts).forEach((contact) => this.changeCard(contact, screenName, card));
  }

  /**
   * Changes the key of somebody in one room.
   *
   * @param contact The room.
   * @param screenName The person.
   * @param card The new key card.
   * @returns Nothing.
   */
  private changeCard(contact: StoredContact, screenName: string, card: KeyCard): void {

    // The person sits only in some of the rooms.
    if (contact.room.isPresent && findSeat(contact.room.value.seats, screenName).isPresent) {

      // The new key leads to another cabinet, so reading starts over.
      this.contactBook.changeContactInDiary(contact.screenName, (oldContact) => changeRoom(oldContact, (room) => changeSeat(room, screenName, { card, pageCount: FIRST_PAGE })));
    }
  }
}
