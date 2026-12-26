/**
 * What the desk tells the windows. Events travel as JSON, so they contain only texts, numbers and truth values.
 */

// Messages and settings appear in events too.
import type { Problem } from "@chatten/foundation";
import type { ChatMessage } from "@chatten/messages";
import type { ServerSettings } from "./desk-command.ts";
import type { NodeView } from "./node-view.ts";

/** Where the person stands. */
export type DeskPhase = "signed-off" | "signing-on" | "choosing-key" | "online" | "reconnecting";

/** Whether somebody can be reached. */
export type Presence = "online" | "away" | "offline";

/** What the desk is doing with Incordex. */
export type ArchiveState = "searching" | "unreachable" | "needs-postage" | "building-cabinet" | "ready";

/** Where a message stands. Nobody else can read it in any of these places. */
export type MessageState = "waiting" | "posted" | "permanent";

/** Somebody on the buddy list, or somebody who wrote a message. */
export interface BuddyView {

  /** The screen name as it was typed. */
  readonly screenName: string;

  /** The group. It is empty for somebody who is not on the buddy list. */
  readonly groupName: string;

  /** Whether the buddy can be reached. */
  readonly presence: Presence;

  /** The away message. */
  readonly awayText: string;

  /** What the buddy wrote about themselves. */
  readonly profileText: string;

  /** How often the buddy was warned lately, in percent. */
  readonly warningLevel: number;

  /** The name of the picture, or an empty text. */
  readonly pictureName: string;

  /** What the person calls the buddy, or an empty text. */
  readonly nickname: string;

  /** What the person wants to remember. */
  readonly note: string;

  /** Whether the buddy stands at the top of the list. */
  readonly isFavorite: boolean;

  /** Whether messages arrive quietly. */
  readonly isMuted: boolean;

  /** Whether the person wants to know when the buddy comes online. */
  readonly isAwaited: boolean;

  /** Whether this is a stranger who wrote first and still waits for an answer. */
  readonly isRequest: boolean;

  /** When the buddy was online most recently, in milliseconds since 1970, or zero. */
  readonly lastSeenAt: number;

  /** How many messages the person has not seen yet. */
  readonly unreadCount: number;

  /** When somebody wrote most recently, in milliseconds since 1970, or zero. */
  readonly lastMessageAt: number;

  /** Whether messages from the buddy are dropped. */
  readonly isBlocked: boolean;

  /** Whether the key card of the buddy is known, which is needed to seal messages. */
  readonly hasKey: boolean;

  /** Whether the buddy showed a different key card lately. */
  readonly hasNewKey: boolean;

  /** The number to compare on the phone. It is empty until the key card is known. */
  readonly safetyNumber: string;

  /** The number of the new key card. It is empty unless there is one. */
  readonly newSafetyNumber: string;

  /** Whether this is a chat room. Its screen name is random, and its title is the nickname. */
  readonly isRoom: boolean;

  /** Whether the person has left the room. */
  readonly hasLeftRoom: boolean;

  /** Everybody else in the room. The list is empty for a buddy. */
  readonly members: readonly RoomMemberView[];
}

/** Somebody in a chat room. */
export interface RoomMemberView {

  /** The screen name. */
  readonly screenName: string;

  /** What the person calls the member, or the screen name. */
  readonly shownName: string;

  /** The name of the picture, or an empty text. */
  readonly pictureName: string;

  /** Whether the member can be reached. */
  readonly presence: Presence;

  /** Whether the member has left the room. */
  readonly hasLeft: boolean;
}

/** The person at this computer. */
export interface SelfView {

  /** The screen name. */
  readonly screenName: string;

  /** The away message, or an empty text. */
  readonly awayText: string;

  /** What buddies can read about the person. */
  readonly profileText: string;

  /** How often the person was warned lately, in percent. */
  readonly warningLevel: number;

  /** The name of the own picture, or an empty text. */
  readonly pictureName: string;

  /** The away messages that the person has written. */
  readonly awayMessages: readonly string[];

  /** Whether the person has shown that the recovery words are written down. */
  readonly areWordsConfirmed: boolean;
}

/** What is known about Incordex. */
export interface ArchiveView {

  /** What the desk is doing. */
  readonly state: ArchiveState;

  /** The height of the last block. */
  readonly blockHeight: number;

  /** The coins for postage, as text. */
  readonly balanceText: string;

  /** The address that receives coins. */
  readonly walletAddress: string;

  /** How many messages are not on Incordex yet. */
  readonly waitingMessageCount: number;
}

/**
 * How the connection to the IRC server is.
 *
 * - `none`: nobody is signed on.
 * - `connecting`: an attempt is running.
 * - `steady`: everything works.
 * - `unsteady`: the server is late with an answer.
 * - `waiting`: Chatten tries again later.
 * - `elsewhere`: another computer of the person has the screen name.
 */
export type ConnectionState = "none" | "connecting" | "steady" | "unsteady" | "waiting" | "elsewhere";

/** A time without a connection. */
export interface ConnectionGapView {

  /** When it started, in milliseconds since 1970. */
  readonly startedAt: number;

  /** When it ended, or zero while it lasts. */
  readonly endedAt: number;

  /** What went wrong. */
  readonly problem: Problem;
}

/** How the connection went since the person signed on. */
export interface ConnectionView {

  /** How it is now. */
  readonly state: ConnectionState;

  /** Whether the server shows the person as online even without a connection. */
  readonly isPersistent: boolean;

  /** When Chatten tries again, in milliseconds since 1970, or zero. */
  readonly nextAttemptAt: number;

  /** Since when the present connection exists, or zero. */
  readonly connectedAt: number;

  /** How many gaps there were. */
  readonly gapCount: number;

  /** How long all finished gaps were together. */
  readonly gapMilliseconds: number;

  /** The newest gaps in order. */
  readonly gaps: readonly ConnectionGapView[];
}

/** The whole state, except for the messages. */
export interface DeskSnapshot {

  /** Where the person stands. */
  readonly phase: DeskPhase;

  /** How the connection to the IRC server is. */
  readonly connection: ConnectionView;

  /** What went wrong most recently, for the sign-on window. */
  readonly problem: Problem;

  /** Whether this computer has a key that the password does not open. */
  readonly hasLockedKey: boolean;

  /** The person at this computer. */
  readonly self: SelfView;

  /** Everybody the person knows. */
  readonly buddies: readonly BuddyView[];

  /** The groups in order. */
  readonly groupNames: readonly string[];

  /** What is known about Incordex. */
  readonly archive: ArchiveView;

  /** Where the servers are. */
  readonly settings: ServerSettings;

  /** The own node of Incordex. */
  readonly node: NodeView;
}

/** How far an own message has come. Older versions of Chatten send no receipts. */
export type ReceiptState = "none" | "delivered" | "read";

/** One emoji below a message. */
export interface ReactionView {

  /** The emoji. */
  readonly emoji: string;

  /** Whether the person at this computer reacted with it. */
  readonly isOwn: boolean;

  /** The others who reacted with it. In a chat of two, the names are empty. */
  readonly writerNames: readonly string[];
}

/** A message in a window. */
export interface MessageView {

  /** The message. */
  readonly message: ChatMessage;

  /** Whether the person at this computer wrote it. */
  readonly isOwn: boolean;

  /** Who wrote it in a chat room. The text is empty for own messages and in chats of two. */
  readonly writerName: string;

  /** Where the message stands. */
  readonly state: MessageState;

  /** The block with the message. It is zero until the message is permanent. */
  readonly blockHeight: number;

  /** How far an own message has come. */
  readonly receipt: ReceiptState;

  /** What people say to the message with an emoji. */
  readonly reactions: readonly ReactionView[];

  /** Whether the person has not seen the message yet. */
  readonly isUnread: boolean;
}

/** Tells the whole state. */
export interface SnapshotEvent {

  /** Identifies this event. */
  readonly kind: "snapshot";

  /** The state. */
  readonly snapshot: DeskSnapshot;
}

/** Asks the main window to open a chat room, because the person has just entered it. */
export interface RoomOpenedEvent {

  /** Identifies this event. */
  readonly kind: "room-opened";

  /** The name of the room. */
  readonly screenName: string;
}

/** Tells all messages of one chat. */
export interface ConversationEvent {

  /** Identifies this event. */
  readonly kind: "conversation";

  /** The buddy. */
  readonly screenName: string;

  /** The messages in order. */
  readonly messages: readonly MessageView[];

  /** The message that the person has not finished yet. */
  readonly draft: string;

  /** Whether there are more messages in the past. */
  readonly hasEarlierMessages: boolean;
}

/** Something happened that deserves a sound. */
export type Chime = "door-open" | "door-close" | "message-in" | "message-out";

/** Plays a sound. */
export interface ChimeEvent {

  /** Identifies this event. */
  readonly kind: "chime";

  /** The sound. */
  readonly chime: Chime;
}

/** Opens the window of a chat, because somebody wrote. */
export interface MessageArrivedEvent {

  /** Identifies this event. */
  readonly kind: "message-arrived";

  /** The buddy who wrote, in lower case. */
  readonly screenName: string;

  /** The name for people to read. */
  readonly spelledName: string;

  /** Whether the message has to arrive without a sound, a window and a notification. */
  readonly isMuted: boolean;

  /** Whether a stranger wrote. */
  readonly isRequest: boolean;

  /** Whether the message was written in a chat room. */
  readonly isRoom: boolean;
}

/** Tells that the desk has stopped for good. The native part sends this, because no desk is left. */
export interface DeskLostEvent {

  /** Identifies this event. */
  readonly kind: "desk-lost";
}

/** Tells that the server has been out of reach for a long time. This comes once for each gap. */
export interface ConnectionLostEvent {

  /** Identifies this event. */
  readonly kind: "connection-lost";
}

/** Tells that somebody for whom the person waits has come online. */
export interface BuddyOnlineEvent {

  /** Identifies this event. */
  readonly kind: "buddy-online";

  /** The buddy, in lower case. */
  readonly screenName: string;

  /** The name for people to read. */
  readonly spelledName: string;
}

/** Shows the recovery words. */
export interface RecoveryWordsEvent {

  /** Identifies this event. */
  readonly kind: "recovery-words";

  /** The twenty-four words. They are empty when the password was wrong or missing. */
  readonly recoveryWords: string;

  /** Whether the words were created just now, so that the window has to open by itself. */
  readonly isNewKey: boolean;
}

/** The words that replace the names in braces inside of a text. */
export type TextValues = Readonly<Record<string, string>>;

/** Tells something that needs no answer. */
export interface NoticeEvent {

  /** Identifies this event. */
  readonly kind: "notice";

  /** The text for the person, in English and with names in braces. The window translates it. */
  readonly text: string;

  /** What belongs into the braces. */
  readonly values: TextValues;

  /** The window that asked for something, or an empty text when nobody asked. */
  readonly windowLabel: string;
}

/** Tells that a buddy types, or has stopped. */
export interface TypingEvent {

  /** Identifies this event. */
  readonly kind: "typing";

  /** The buddy. */
  readonly screenName: string;

  /** Whether the buddy types right now. */
  readonly isTyping: boolean;
}

/** One picture. The state names pictures instead of repeating them all the time. */
export interface PictureView {

  /** The name. */
  readonly pictureName: string;

  /** The address that a window can draw. It contains the whole picture. */
  readonly pictureAddress: string;
}

/** Tells all pictures that appear in the state. */
export interface PicturesEvent {

  /** Identifies this event. */
  readonly kind: "pictures";

  /** The pictures. */
  readonly pictures: readonly PictureView[];
}

/** Wants a chat in the window with the tabs. */
export interface ChatWantedEvent {

  /** Identifies this event. */
  readonly kind: "chat-wanted";

  /** The buddy, in lower case. */
  readonly screenName: string;

  /** Whether the person asked for the chat. Otherwise, it stays behind the others. */
  readonly isWanted: boolean;
}

/** Tells whether the servers answer. */
export interface ServersTestedEvent {

  /** Identifies this event. */
  readonly kind: "servers-tested";

  /** What is wrong with the IRC server. The text is empty when it fits. */
  readonly ircProblem: Problem;

  /** What is wrong with the Incordex node. The text is empty when it answers. */
  readonly nodeProblem: Problem;
}

/** Tells what a file costs before it is sent. */
export interface FilePricedEvent {

  /** Identifies this event. */
  readonly kind: "file-priced";

  /** The size of the file, which tells different questions apart. */
  readonly byteLength: number;

  /** The price in coins. It is empty when nobody knows it right now. */
  readonly priceText: string;

  /** Whether the person has enough coins. */
  readonly isAffordable: boolean;
}

/** Carries a photo that a window wants to show. */
export interface PhotoLoadedEvent {

  /** Identifies this event. */
  readonly kind: "photo-loaded";

  /** The identifier of the message. */
  readonly identifier: string;

  /** What came of it. A late photo is still on its way to Incordex. */
  readonly outcome: "shown" | "late" | "refused";

  /** The address under which a window can draw the photo, or an empty text. */
  readonly pictureAddress: string;
}

/** Every possible event. */
export type DeskEvent = SnapshotEvent | RoomOpenedEvent | FilePricedEvent | PhotoLoadedEvent | ChatWantedEvent | ServersTestedEvent | BuddyOnlineEvent | ConnectionLostEvent | DeskLostEvent | ConversationEvent | ChimeEvent | MessageArrivedEvent | RecoveryWordsEvent | NoticeEvent | TypingEvent | PicturesEvent;
