/**
 * What a chat shows about chat rooms: invitations, and who has come or left.
 */

// The elements and the facts of messages.
import type { MessageView } from "@chatten/desk-protocol";
import { listMemberNames, readInvitation, readRoomFacts, type RoomIncident } from "@chatten/messages";
import { createButton, createDrawing, createElement } from "../foundation/elements.ts";
import { translate } from "../foundation/language.ts";
import { ROOM_DRAWING } from "./drawings.ts";

/** What stands in the chat for each incident. */
const INCIDENT_TEXTS: Readonly<Record<RoomIncident, string>> = {
  opened: "{name} has opened this chat room for {names}.",
  invited: "{name} has invited {names}.",
  joined: "{name} is here.",
  left: "{name} has left.",
};

/** A line for something that this version does not know. */
const UNKNOWN_INCIDENT = "Something has happened that needs a newer version of Chatten.";

/**
 * Describes what has happened in a room.
 *
 * @param view The message.
 * @param writerName The name of the writer.
 * @returns One sentence.
 */
export function describeIncident(view: MessageView, writerName: string): string {

  // Read what has happened.
  const facts = readRoomFacts(view.message);

  // A newer version can know more.
  return facts.isPresent ? translate(INCIDENT_TEXTS[facts.value.incident], { name: writerName, names: listMemberNames(facts.value.members).join(", ") }) : translate(UNKNOWN_INCIDENT);
}

/**
 * Draws an invitation.
 *
 * @param view The message.
 * @param joinRoom Accepts the invitation.
 * @returns The elements. The list is empty when the message makes no sense.
 */
export function createInvitation(view: MessageView, joinRoom: (identifier: string) => void): readonly Node[] {

  // Read the invitation.
  const invitation = readInvitation(view.message);

  // Something that cannot be read is explained by the caller.
  if (!invitation.isPresent) {

    // Draw nothing.
    return [];
  }

  // Take the facts apart.
  const { title, members } = invitation.value;

  // Name everybody who can read along.
  const names = listMemberNames(members).join(", ");

  // A second click opens the room again.
  return [
    createElement("span", { className: "file-card", attributes: { "data-invitation": view.message.identifier } }, [
      createDrawing(ROOM_DRAWING, "file-picture"),
      createElement("span", { className: "file-words" }, [createElement("span", { className: "file-name", text: title, hint: title }), createElement("span", { className: "file-size", text: names, hint: names })]),
      ...(view.isOwn ? [] : [createButton({ className: "text-button file-button", text: translate("Join") }, () => joinRoom(view.message.identifier))]),
    ]),
  ];
}
