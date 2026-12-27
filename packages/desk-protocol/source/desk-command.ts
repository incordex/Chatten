/**
 * What the windows ask the desk to do. Commands travel as JSON.
 */

// Messages have a look.
import type { TextStyle } from "@chatten/messages";
import type { ChangeDepositCommand, ChangeHeldDataEarningCommand, ChangeNodeSettingsCommand, DeleteNodeDataCommand } from "./node-view.ts";

/** Where the servers are. */
export interface ServerSettings {

  /** The name of the computer with the IRC server. */
  readonly ircHost: string;

  /** The port of the IRC server. */
  readonly ircPort: number;

  /** The name of the computer with the Incordex node. */
  readonly nodeHost: string;

  /** The port on which the Incordex node answers wallets. */
  readonly nodePort: number;
}

/** Asks for the current state, because a window has just opened. */
export interface RefreshCommand {

  /** Identifies this command. */
  readonly kind: "refresh";
}

/** Signs on. */
export interface SignOnCommand {

  /** Identifies this command. */
  readonly kind: "sign-on";

  /** The screen name. */
  readonly screenName: string;

  /** The password. */
  readonly password: string;

  /** Whether the screen name is new. */
  readonly isRegistration: boolean;

  /** Whether the person wants it now. A start together with the computer leaves another computer of the person alone. */
  readonly isByHand: boolean;
}

/** Goes on with a visit after the desk has crashed. No window sends this. */
export interface ResumeVisitCommand {

  /** Identifies this command. */
  readonly kind: "resume-visit";

  /** Who was signed on. */
  readonly credentials: SignOnCommand;

  /** Where the servers of the visit are. */
  readonly settings: ServerSettings;

  /** The away message, or an empty text. */
  readonly awayText: string;
}

/** Creates a new key after the first sign-on. */
export interface CreateKeyCommand {

  /** Identifies this command. */
  readonly kind: "create-key";
}

/** Brings an existing key to this computer. */
export interface RestoreKeyCommand {

  /** Identifies this command. */
  readonly kind: "restore-key";

  /** The twenty-four words. */
  readonly recoveryWords: string;
}

/** Shows the recovery words. */
export interface RevealWordsCommand {

  /** Identifies this command. */
  readonly kind: "reveal-words";

  /** The password. It is not needed until the person has confirmed new words. */
  readonly password: string;
}

/** Tells that the person has written the recovery words down. */
export interface ConfirmWordsCommand {

  /** Identifies this command. */
  readonly kind: "confirm-words";
}

/** Keeps a message that is not finished yet. */
export interface KeepDraftCommand {

  /** Identifies this command. */
  readonly kind: "keep-draft";

  /** The receiver. */
  readonly screenName: string;

  /** The words so far. */
  readonly text: string;
}

/** Signs off. */
export interface SignOffCommand {

  /** Identifies this command. */
  readonly kind: "sign-off";
}

/** Tries to reach the IRC server at once, instead of waiting for the next attempt. */
export interface ConnectNowCommand {

  /** Identifies this command. */
  readonly kind: "connect-now";
}

/** Changes where the servers are. */
export interface ChangeSettingsCommand {

  /** Identifies this command. */
  readonly kind: "change-settings" | "test-servers";

  /** The new settings. */
  readonly settings: ServerSettings;
}

/** Puts somebody on the buddy list, or moves them to another group. */
export interface AddBuddyCommand {

  /** Identifies this command. */
  readonly kind: "add-buddy";

  /** The screen name. */
  readonly screenName: string;

  /** The group. */
  readonly groupName: string;
}

/** The commands that only need a screen name. */
export interface PersonCommand {

  /** Identifies this command. */
  readonly kind: "remove-buddy" | "block" | "unblock" | "warn" | "trust-new-key" | "accept-buddy" | "open-conversation" | "show-history";

  /** The screen name. */
  readonly screenName: string;
}

/** Sends an instant message. */
export interface SendMessageCommand {

  /** Identifies this command. */
  readonly kind: "send-message";

  /** The receiver. */
  readonly screenName: string;

  /** The words. */
  readonly text: string;

  /** How the words look. */
  readonly style: TextStyle;

  /** The message that this one answers, or an empty text. */
  readonly reference: string;
}

/** What the person can change about a buddy. The buddy never learns any of it. */
export interface BuddyChange {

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
}

/** Changes what the person knows about a buddy. */
export interface ChangeBuddyCommand {

  /** Identifies this command. */
  readonly kind: "change-buddy";

  /** The buddy. */
  readonly screenName: string;

  /** The changed parts. */
  readonly change: Partial<BuddyChange>;
}

/** Brings the groups into a new order. New names become new groups. */
export interface ArrangeGroupsCommand {

  /** Identifies this command. */
  readonly kind: "arrange-groups";

  /** The names in the new order. */
  readonly groupNames: readonly string[];
}

/** Gives a group another name. */
export interface RenameGroupCommand {

  /** Identifies this command. */
  readonly kind: "rename-group";

  /** The group. */
  readonly groupName: string;

  /** The new name. */
  readonly newName: string;
}

/** Deletes a group. Its members move to another one. */
export interface DeleteGroupCommand {

  /** Identifies this command. */
  readonly kind: "delete-group";

  /** The group. */
  readonly groupName: string;
}

/** Keeps the away messages that the person has written. */
export interface KeepAwayMessagesCommand {

  /** Identifies this command. */
  readonly kind: "keep-away-messages";

  /** All messages. */
  readonly awayMessages: readonly string[];
}

/** Reacts to a message with an emoji, or takes the reaction back. */
export interface ReactCommand {

  /** Identifies this command. */
  readonly kind: "react";

  /** The buddy. */
  readonly screenName: string;

  /** The message. */
  readonly reference: string;

  /** The emoji, or an empty text to take the reaction back. */
  readonly emoji: string;
}

/** Tells that the person has seen the whole chat. */
export interface MarkReadCommand {

  /** Identifies this command. */
  readonly kind: "mark-read";

  /** The buddy. */
  readonly screenName: string;

  /** Whether the buddy may know. */
  readonly isBuddyTold: boolean;
}

/** Writes a chat into a file. */
export interface SaveChatCommand {

  /** Identifies this command. */
  readonly kind: "save-chat";

  /** The buddy. */
  readonly screenName: string;

  /** The kind of file. */
  readonly format: "text" | "page";
}

/** Opens a page in the browser of the system. */
export interface OpenLinkCommand {

  /** Identifies this command. */
  readonly kind: "open-link";

  /** The address, which must start with http or https. */
  readonly address: string;
}

/** Leaves the computer, or comes back. */
export interface SetAwayCommand {

  /** Identifies this command. */
  readonly kind: "set-away";

  /** The away message, or an empty text after coming back. */
  readonly awayText: string;
}

/** Changes what buddies can read about the person. */
export interface SetProfileCommand {

  /** Identifies this command. */
  readonly kind: "set-profile";

  /** The new text. */
  readonly profileText: string;
}

/** Changes the picture that buddies see. */
export interface SetPictureCommand {

  /** Identifies this command. */
  readonly kind: "set-picture";

  /** The new picture in the base64 alphabet, or an empty text to remove it. */
  readonly picture: string;
}

/** Tells a buddy that the person types, or has stopped. */
export interface TypingCommand {

  /** Identifies this command. */
  readonly kind: "typing";

  /** The buddy. */
  readonly screenName: string;

  /** Whether the person types right now. */
  readonly isTyping: boolean;
}

/** Gives coins to a buddy, so that the buddy can keep chats too. */
export interface SendPostageCommand {

  /** Identifies this command. */
  readonly kind: "send-postage";

  /** The receiver. */
  readonly screenName: string;

  /** The amount in coins, as typed. */
  readonly amountText: string;
}

/** Brings a chat behind a tab, because all chats share one window. */
export interface ShowChatCommand {

  /** Identifies this command. */
  readonly kind: "show-chat";

  /** The buddy. */
  readonly screenName: string;

  /** Whether the person asked for the chat. Otherwise, it stays behind the others. */
  readonly isWanted: boolean;
}

/** Asks what a file would cost. */
export interface PriceFileCommand {

  /** Identifies this command. */
  readonly kind: "price-file";

  /** The size of the file. */
  readonly byteLength: number;
}

/** Sends a photo or a file. */
export interface SendFileCommand {

  /** Identifies this command. */
  readonly kind: "send-file";

  /** The receiver. */
  readonly screenName: string;

  /** The words that come with the file. */
  readonly text: string;

  /** How the words look. */
  readonly style: TextStyle;

  /** The message that this one answers, or an empty text. */
  readonly reference: string;

  /** The name of the file. */
  readonly fileName: string;

  /** The bytes in the base64 alphabet. */
  readonly content: string;
}

/** Uses a photo or a file from a chat. */
export interface UseFileCommand {

  /** Shows the photo in a window, or saves the file in the downloads. */
  readonly kind: "load-photo" | "save-file";

  /** The chat. */
  readonly screenName: string;

  /** The identifier of the message. */
  readonly identifier: string;
}

/** Opens a new chat room. */
export interface OpenRoomCommand {

  /** Identifies this command. */
  readonly kind: "open-room";

  /** The title of the room. */
  readonly title: string;

  /** The buddies who are invited. */
  readonly screenNames: readonly string[];
}

/** Invites more buddies into a chat room. */
export interface InviteCommand {

  /** Identifies this command. */
  readonly kind: "invite";

  /** The room. */
  readonly screenName: string;

  /** The buddies who are invited. */
  readonly screenNames: readonly string[];
}

/** Accepts an invitation into a chat room. */
export interface JoinRoomCommand {

  /** Identifies this command. */
  readonly kind: "join-room";

  /** The buddy who has sent the invitation. */
  readonly screenName: string;

  /** The identifier of the message with the invitation. */
  readonly identifier: string;
}

/** Leaves a chat room. */
export interface LeaveRoomCommand {

  /** Identifies this command. */
  readonly kind: "leave-room";

  /** The room. */
  readonly screenName: string;
}

/** Every possible command. */
export type DeskCommand =
  | RefreshCommand
  | SignOnCommand
  | ResumeVisitCommand
  | CreateKeyCommand
  | RestoreKeyCommand
  | RevealWordsCommand
  | ConfirmWordsCommand
  | KeepDraftCommand
  | SignOffCommand
  | ConnectNowCommand
  | ChangeSettingsCommand
  | ChangeNodeSettingsCommand
  | DeleteNodeDataCommand
  | ChangeDepositCommand
  | ChangeHeldDataEarningCommand
  | ShowChatCommand
  | AddBuddyCommand
  | PersonCommand
  | SendMessageCommand
  | ReactCommand
  | ChangeBuddyCommand
  | ArrangeGroupsCommand
  | RenameGroupCommand
  | DeleteGroupCommand
  | KeepAwayMessagesCommand
  | MarkReadCommand
  | SaveChatCommand
  | OpenLinkCommand
  | PriceFileCommand
  | SendFileCommand
  | UseFileCommand
  | OpenRoomCommand
  | InviteCommand
  | JoinRoomCommand
  | LeaveRoomCommand
  | SetAwayCommand
  | SetProfileCommand
  | SetPictureCommand
  | TypingCommand
  | SendPostageCommand;

/** A command together with the window that sent it, so that problems appear in the right place. */
export interface AddressedCommand {

  /** The name of the window. */
  readonly windowLabel: string;

  /** The command. */
  readonly command: DeskCommand;
}
