/**
 * The desk signs on, opens the account, carries out the commands of the windows, and tells them what has changed.
 */

// The parts of the desk.
import { AccountFiles, readSettings, writeSettings } from "@chatten/account-store";
import { ArchiveFailure, formatCoins, testNode } from "@chatten/archive";
import type { ArchiveView, DeskCommand, DeskEvent, DeskPhase, DeskSnapshot, JoinRoomCommand, PersonCommand, ResumeVisitCommand, SaveChatCommand, SelfView, ServerSettings, SignOnCommand, TextValues, UseFileCommand } from "@chatten/desk-protocol";
import { createProblem, NO_PROBLEM, type Problem } from "@chatten/foundation";
import { createSeed, decodeRecoveryWords } from "@chatten/identity";
import { ConnectionKeeper, type EndReason, isScreenName, normalizeScreenName, testIrcServer } from "@chatten/irc-client";
import { NodeKeeper, type NodeProgram } from "@chatten/node-keeper";
import { countFileParts, createPictureAddress, encodePicture, isPromisedPhoto, NO_PICTURE } from "@chatten/messages";
import { ABSENT, createPresent, type Optional } from "@incordex/primitives";
import { openLink } from "./browser.ts";
import { writeChatFile, writeReceivedFile } from "./chat-file.ts";
import { ConnectionLog, NO_CONNECTION } from "./connection-log.ts";
import { type DeskRhythm, STANDARD_DESK_RHYTHM } from "./desk-rhythm.ts";
import { arrangeGroups, deleteGroup, listGroupNames, renameGroup } from "./groups.ts";
import { type AccountHost, OpenAccount } from "./open-account.ts";
import { createPictureViews, NO_PICTURE_NAME } from "./picture-name.ts";
import { listNodePeople } from "./node-people.ts";
import { nameContact } from "./rooms.ts";
import { countWaitingMessages, createBuddyViews, createMessageViews, listWaitingIdentifiers } from "./views.ts";

/** Changes are shown together after this pause. */
const UPDATE_PAUSE_IN_MILLISECONDS = 30;

/** Finds a space in a password. */
const SPACE_PATTERN = /\s/u;

/** The window of a notice for which nobody asked. */
const NO_WINDOW = "";

/** The words, when they stay hidden. */
const HIDDEN_WORDS = "";

/** Nobody knows the price. */
const NO_PRICE = "";

/** The number of elements in an empty list. */
const EMPTY_LENGTH = 0;

/** Before the sign-on, nobody can look for a deposit. */
const NOTHING_FOUND = "";

/** The person before the sign-on. */
const NOBODY: SelfView = { screenName: "", awayText: "", profileText: "", warningLevel: 0, awayMessages: [], pictureName: NO_PICTURE_NAME, areWordsConfirmed: true };

/** What is known about Incordex before the sign-on. */
const UNKNOWN_ARCHIVE: ArchiveView = { state: "searching", blockHeight: 0, balanceText: "0", walletAddress: "", waitingMessageCount: 0 };

/** The person who is signing on or online. */
interface Visit {

  /** The credentials, which are needed again after a lost connection. */
  readonly credentials: SignOnCommand;

  /** The files of the screen name. */
  readonly files: AccountFiles;

  /** Where the servers are. Later changes in Setup do not move this visit. */
  readonly settings: ServerSettings;
}

/** Remembers how to go on with a visit after a crash, or forgets it. */
export type VisitMemory = (command: Optional<ResumeVisitCommand>) => void;

/**
 * Remembers nothing, because nobody starts this desk again.
 *
 * @returns Nothing.
 */
function forgetVisits(): void {

  // Tests and the preview do without it.
}

/**
 * Asks Incordex something that can wait.
 *
 * @param question The question.
 * @returns A promise of the answer. It is absent when the node does not answer.
 */
async function ignoreArchiveFailure<Answer>(question: () => Promise<Optional<Answer>>): Promise<Optional<Answer>> {

  // The node can be away.
  try {

    // Ask it.
    return await question();
  } catch (failure) {

    // Everything else is a mistake in the program.
    if (!(failure instanceof ArchiveFailure)) {

      // Do not hide it.
      throw failure;
    }

    // The status line tells about the node already.
    return ABSENT;
  }
}

/** Everything behind the windows. */
export class Desk {

  /** The directory of Chatten. */
  private readonly dataDirectory: string;

  /** Sends events to the windows. */
  private readonly emitEvent: (event: DeskEvent) => void;

  /** Remembers how to go on after a crash. */
  private readonly rememberVisit: VisitMemory;

  /** What it remembers, as text, so that nothing is said twice. */
  private lastResumptionText = JSON.stringify(ABSENT);

  /** All durations. */
  private readonly rhythm: DeskRhythm;

  /** Where the servers are. */
  private settings: ServerSettings;

  /** Where the person stands. */
  private phase: DeskPhase = "signed-off";

  /** What went wrong most recently. */
  private problem: Problem = NO_PROBLEM;

  /** The person who is signing on or online. */
  private visit: Optional<Visit> = ABSENT;

  /** Keeps the person on the IRC server for the whole visit. */
  private keeper: Optional<ConnectionKeeper> = ABSENT;

  /** Remembers how the connection went. */
  private connectionLog: Optional<ConnectionLog> = ABSENT;

  /** The timer that tells about a long gap. */
  private readonly longGapTimers = new Set<NodeJS.Timeout>();

  /** The open account. */
  private account: Optional<OpenAccount> = ABSENT;

  /** The chats whose windows are outdated. */
  private readonly outdatedConversations = new Set<string>();

  /** The chats whose windows want all messages. */
  private readonly fullHistories = new Set<string>();

  /** The timer of the next update. */
  private readonly updateTimers = new Set<NodeJS.Timeout>();

  /** The window whose command is being carried out. */
  private askingWindow = NO_WINDOW;

  /** The own node. It belongs to the computer and not to an account. */
  private readonly nodeKeeper: NodeKeeper;

  /** The last snapshot as text, so that windows are not bothered with repetitions. */
  private lastSnapshotText = "";

  /** The last pictures as text, for the same reason. */
  private lastPicturesText = "";

  /**
   * Prepares the desk.
   *
   * @param dataDirectory The directory of Chatten.
   * @param emitEvent Sends events to the windows.
   * @param rhythm When to try again after a lost connection. Tests use a quicker one.
   * @param rememberVisit Remembers how to go on after a crash.
   * @param nodeProgram Starts this program as a node. It is absent where that is not possible.
   */
  constructor(dataDirectory: string, emitEvent: (event: DeskEvent) => void, rhythm: DeskRhythm = STANDARD_DESK_RHYTHM, rememberVisit: VisitMemory = forgetVisits, nodeProgram: NodeProgram = ABSENT) {

    // Keep the directory for the accounts.
    this.dataDirectory = dataDirectory;

    // Keep the way to the windows.
    this.emitEvent = emitEvent;

    // Keep the durations for each visit.
    this.rhythm = rhythm;

    // Keep the memory.
    this.rememberVisit = rememberVisit;

    // Read where the servers are.
    this.settings = readSettings(dataDirectory);

    // The own node runs, if the person wants it.
    this.nodeKeeper = new NodeKeeper(dataDirectory, nodeProgram, () => this.scheduleUpdate());
  }

  /**
   * Carries out a command.
   *
   * @param command The command.
   * @param windowLabel The window that sent the command.
   * @returns A promise that resolves when the command is done.
   */
  async executeCommand(command: DeskCommand, windowLabel: string = NO_WINDOW): Promise<void> {

    // Some commands work without an account.
    switch (command.kind) {
      case "refresh":
        this.withAccount((account) => this.emitPictures(account));
        this.emitSnapshot();
        break;
      case "sign-on":
        this.signOn(command);
        break;
      case "resume-visit":
        await this.resumeVisit(command);
        break;
      case "create-key":
        await this.createKey();
        break;
      case "restore-key":
        await this.restoreKey(command.recoveryWords);
        break;
      case "sign-off":
        this.signOff(NO_PROBLEM);
        break;
      case "connect-now":
        this.withKeeper((keeper) => keeper.connectNow(true));
        break;
      case "change-settings":
        this.changeSettings(command.settings);
        break;
      case "change-node-settings":
        this.nodeKeeper.changeSettings(command.nodeSettings);
        break;
      case "delete-node-data":
        this.nodeKeeper.deleteData();
        break;
      case "test-servers":
        await this.testServers(command.settings);
        break;
      case "show-chat":
        this.emitEvent({ kind: "chat-wanted", screenName: command.screenName, isWanted: command.isWanted });
        break;
      default:
        this.askingWindow = windowLabel;
        this.executeAccountCommand(command);
        this.askingWindow = NO_WINDOW;
        break;
    }

    // Most commands change something.
    this.scheduleUpdate();
  }

  /**
   * Closes everything, because the program ends.
   *
   * @returns Nothing.
   */
  close(): void {

    // Say goodbye to the server and keep the state.
    this.signOff(NO_PROBLEM);

    // The own node ends too.
    this.nodeKeeper.close();

    // Nobody needs an update any more.
    this.clearTimers(this.updateTimers);
  }

  /**
   * Carries out a command that needs an open account.
   *
   * @param command The command.
   * @returns Nothing.
   */
  private executeAccountCommand(command: Exclude<DeskCommand, Record<"kind", "refresh" | "sign-on" | "resume-visit" | "create-key" | "restore-key" | "sign-off" | "connect-now" | "change-settings" | "change-node-settings" | "delete-node-data" | "test-servers" | "show-chat">>): void {

    // A window can be slower than a sign-off.
    if (!this.account.isPresent) {

      // Ignore the command.
      return;
    }

    // Take the account out of the optional.
    const account = this.account.value;

    // Each command has its own method.
    switch (command.kind) {
      case "reveal-words":
        this.revealWords(account, command.password);
        break;
      case "confirm-words":
        account.contactBook.noteWords(true);
        break;
      case "keep-draft":
        this.withValidName(command.screenName, () => account.keepDraft(command.screenName, command.text));
        break;
      case "set-away":
        this.withKeeper((keeper) => keeper.announceAway(account.changeAwayText(command.awayText)));
        break;
      case "set-profile":
        account.changeProfile(command.profileText);
        break;
      case "set-picture":
        account.changePicture(command.picture);
        break;
      case "typing":
        account.courier.sendTyping(command.screenName, command.isTyping);
        break;
      case "add-buddy":
        this.withValidName(command.screenName, () => account.addBuddy(command.screenName, command.groupName));
        break;
      case "send-message":
        this.withOpenChat(command.screenName, () => account.sendMessage(command.screenName, command.text, command.style, command.reference));
        break;
      case "react":
        this.withOpenChat(command.screenName, () => account.react(command.screenName, command.reference, command.emoji));
        break;
      case "change-buddy":
        this.withValidName(command.screenName, () => account.changeBuddy(command.screenName, command.change));
        break;
      case "arrange-groups":
        account.changeGroups(arrangeGroups(account.contactBook.readState(), command.groupNames));
        break;
      case "rename-group":
        account.changeGroups(renameGroup(account.contactBook.readState(), command.groupName, command.newName));
        break;
      case "delete-group":
        account.changeGroups(deleteGroup(account.contactBook.readState(), command.groupName));
        break;
      case "keep-away-messages":
        account.contactBook.changeLists({ awayMessages: command.awayMessages });
        break;
      case "mark-read":
        this.withValidName(command.screenName, () => account.courier.noteReading(command.screenName, command.isBuddyTold));
        break;
      case "save-chat":
        this.saveChat(account, command);
        break;
      case "price-file":
        this.runSlowly(this.priceFile(account, command.byteLength));
        break;
      case "open-room":
        this.showRoom(account.roomKeeper.openRoom(command.title, command.screenNames));
        break;
      case "join-room":
        this.joinRoom(account, command);
        break;
      case "invite":
        account.roomKeeper.inviteToRoom(command.screenName, command.screenNames);
        break;
      case "leave-room":
        account.roomKeeper.leaveRoom(command.screenName);
        break;
      case "send-file":
        this.withOpenChat(command.screenName, () => account.sendFile(command.screenName, command));
        break;
      case "load-photo":
        this.runSlowly(this.loadPhoto(account, command));
        break;
      case "save-file":
        this.runSlowly(this.saveFile(account, command));
        break;
      case "open-link":
        openLink(command.address);
        break;
      case "change-held-data-earning":
        account.depositKeeper.changeHeldDataEarning(command.isWanted);
        break;
      case "change-deposit":
        this.runSlowly(account.depositKeeper.changeDeposit(command.amountText));
        break;
      case "send-postage":
        account.sendPostage(command.screenName, command.amountText);
        break;
      default:
        this.withValidName(command.screenName, () => this.executePersonCommand(account, command));
        break;
    }
  }

  /**
   * Carries out a command that only needs a screen name.
   *
   * @param account The open account.
   * @param command The command.
   * @returns Nothing.
   */
  private executePersonCommand(account: OpenAccount, command: PersonCommand): void {

    // Each command has its own method.
    switch (command.kind) {
      case "remove-buddy":
        account.removeBuddy(command.screenName);
        break;
      case "block":
        account.changeBlock(command.screenName, true);
        break;
      case "unblock":
        account.changeBlock(command.screenName, false);
        break;
      case "warn":
        account.warn(command.screenName);
        break;
      case "accept-buddy":
        account.courier.acceptPerson(command.screenName);
        break;
      case "trust-new-key":
        account.trustNewKey(command.screenName);
        break;
      case "open-conversation":
        account.openConversation(command.screenName);
        this.fullHistories.delete(normalizeScreenName(command.screenName));
        this.outdatedConversations.add(normalizeScreenName(command.screenName));
        break;
      case "show-history":
        this.fullHistories.add(normalizeScreenName(command.screenName));
        this.outdatedConversations.add(normalizeScreenName(command.screenName));
        break;
    }
  }

  /**
   * Accepts an invitation into a chat room.
   *
   * @param account The open account.
   * @param command The message with the invitation.
   * @returns Nothing.
   */
  private joinRoom(account: OpenAccount, command: JoinRoomCommand): void {

    // Go into the room.
    const roomName = account.roomKeeper.joinRoom(command.screenName, command.identifier);

    // Whoever accepts an invitation wants to talk to the writer too.
    if (roomName.isPresent) {

      // Strangers become contacts.
      account.courier.acceptPerson(command.screenName);
    }

    // Open the window.
    this.showRoom(roomName);
  }

  /**
   * Opens the window of a chat room.
   *
   * @param roomName The room, or an absent value when there is none.
   * @returns Nothing.
   */
  private showRoom(roomName: Optional<string>): void {

    // A notice has explained the problem already.
    if (roomName.isPresent) {

      // The window needs to know the room.
      this.scheduleUpdate();

      // The main window opens all others.
      this.emitEvent({ kind: "room-opened", screenName: roomName.value });
    }
  }

  /**
   * Does something only when somebody can receive a message there.
   *
   * @param screenName The buddy or the room.
   * @param action What to do.
   * @returns Nothing.
   */
  private withOpenChat(screenName: string, action: () => void): void {

    // Look for a room.
    const contact = this.account.isPresent ? this.account.value.contactBook.findContact(screenName) : ABSENT;

    // Whoever has left does not speak any more.
    if (contact.isPresent && contact.value.room.isPresent && contact.value.room.value.hasLeft) {

      // The window can be older than that.
      this.emitNotice("You have left this chat room.", {});
    } else {

      // Buddies need a valid name.
      this.withValidName(screenName, action);
    }
  }

  /**
   * Lets something run beside everything else.
   *
   * @param work The work.
   * @returns Nothing.
   */
  private runSlowly(work: Promise<void>): void {

    // The work reports everything that can happen, so this is a mistake in the program.
    work.catch((failure: unknown) => console.error(failure));
  }

  /**
   * Tells what a file would cost.
   *
   * @param account The open account.
   * @param byteLength The size of the file.
   * @returns A promise that resolves when the window knows the price.
   */
  private async priceFile(account: OpenAccount, byteLength: number): Promise<void> {

    // Without a node, nobody knows the price.
    const price = await ignoreArchiveFailure(() => account.postman.priceFile(byteLength, countFileParts(byteLength)));

    // The window shows it before anything is sent.
    this.emitEvent({ kind: "file-priced", byteLength, priceText: price.isPresent ? formatCoins(price.value) : NO_PRICE, isAffordable: price.isPresent && price.value < account.postman.readView().balance });
  }

  /**
   * Loads a photo for a window.
   *
   * @param account The open account.
   * @param command The message with the photo.
   * @returns A promise that resolves when the window has an answer.
   */
  private async loadPhoto(account: OpenAccount, command: UseFileCommand): Promise<void> {

    // Take the command apart.
    const { screenName, identifier } = command;

    // Look on this computer first, and on Incordex afterwards.
    const file = await ignoreArchiveFailure(() => account.findFile(screenName, identifier));

    // Never draw something else than the message has promised.
    const isShowable = file.isPresent && isPromisedPhoto(file.value.fileBytes, file.value.facts);

    // A late photo is asked for again.
    this.emitEvent({
      kind: "photo-loaded",
      identifier,
      outcome: isShowable ? "shown" : file.isPresent ? "refused" : "late",
      pictureAddress: isShowable ? createPictureAddress(encodePicture(file.value.fileBytes)) : NO_PICTURE,
    });
  }

  /**
   * Saves a file from a chat in the downloads.
   *
   * @param account The open account.
   * @param command The message with the file.
   * @returns A promise that resolves when the person knows the result.
   */
  private async saveFile(account: OpenAccount, command: UseFileCommand): Promise<void> {

    // Take the command apart.
    const { screenName, identifier } = command;

    // Another command may come from another window in the meantime.
    const { askingWindow } = this;

    // Look for the file.
    const file = await ignoreArchiveFailure(() => account.findFile(screenName, identifier));

    // Say where the file is, or why there is none.
    this.emitEvent(
      file.isPresent
        ? { kind: "notice", text: "Saved: {path}", values: { path: writeReceivedFile(file.value.facts.name, file.value.fileBytes) }, windowLabel: askingWindow }
        : { kind: "notice", text: "This file is still on its way to Incordex. Please try again in a moment.", values: {}, windowLabel: askingWindow },
    );
  }

  /**
   * Tells something to the person, in the window where it belongs.
   *
   * @param text The text with names in braces.
   * @param values What belongs into the braces.
   * @returns Nothing.
   */
  private emitNotice(text: string, values: TextValues): void {

    // Work in the background belongs to no window.
    this.emitEvent({ kind: "notice", text, values, windowLabel: this.askingWindow });
  }

  /**
   * Shows the recovery words to the owner only.
   *
   * @param account The open account.
   * @param password The password as typed.
   * @returns Nothing.
   */
  private revealWords(account: OpenAccount, password: string): void {

    // Whoever sits at the computer for a moment does not know the password.
    const isOwner = this.visit.isPresent && this.visit.value.credentials.password === password;

    // New words stay visible until they are confirmed.
    const isAllowed = isOwner || !account.describeSelf().areWordsConfirmed;

    // The window asks again after a mistake.
    this.emitEvent({ kind: "recovery-words", recoveryWords: isAllowed ? account.recoveryWords : HIDDEN_WORDS, isNewKey: false });
  }

  /**
   * Writes a chat into a file.
   *
   * @param account The open account.
   * @param command Which chat, and what kind of file.
   * @returns Nothing.
   */
  private saveChat(account: OpenAccount, command: SaveChatCommand): void {

    // Look for the chat.
    const contact = account.contactBook.findContact(command.screenName);

    // A window can only ask for a chat that exists.
    if (contact.isPresent) {

      // Write the file, and say where it is.
      this.emitNotice("The chat is saved. The file is not sealed: {path}", { path: writeChatFile(account.screenName, contact.value, command.format) });
    }
  }

  /**
   * Does something only when a screen name makes sense.
   *
   * @param screenName The screen name.
   * @param action What to do.
   * @returns Nothing.
   */
  private withValidName(screenName: string, action: () => void): void {

    // Nobody can be their own buddy.
    const isOwnName = this.visit.isPresent && normalizeScreenName(screenName) === normalizeScreenName(this.visit.value.credentials.screenName);

    // Rooms have names that never go to the server.
    const contact = this.account.isPresent ? this.account.value.contactBook.findContact(screenName) : ABSENT;

    // A wrong name could contain a command for the server.
    if ((contact.isPresent && contact.value.room.isPresent) || (isScreenName(screenName) && !isOwnName)) {

      // Go on.
      action();
    } else {

      // Explain the problem.
      this.emitNotice(isOwnName ? "That is you!" : '"{name}" is not a screen name.', { name: screenName });
    }
  }

  /**
   * Does something with the keeper of the connection, if somebody is signing on or online.
   *
   * @param action What to do.
   * @returns Nothing.
   */
  private withKeeper(action: (keeper: ConnectionKeeper) => void): void {

    // Without a visit, there is none.
    if (this.keeper.isPresent) {

      // Go on.
      action(this.keeper.value);
    }
  }

  /**
   * Starts to sign on.
   *
   * @param credentials The screen name and the password.
   * @returns Nothing.
   */
  private signOn(credentials: SignOnCommand): void {

    // End an earlier visit first.
    this.signOff(NO_PROBLEM);

    // Check the name before the server sees it.
    if (!isScreenName(credentials.screenName) || credentials.password.length === EMPTY_LENGTH) {

      // Explain the problem.
      this.problem = createProblem("Please enter a password and a screen name. Names have 2 to 16 letters, digits, dashes or underscores, and start with a letter.");

      // Stay signed off.
      return;
    }

    // Most IRC servers do not accept spaces in new passwords.
    if (credentials.isRegistration && SPACE_PATTERN.test(credentials.password)) {

      // Explain the problem.
      this.problem = createProblem("Please choose a password without spaces.");

      // Stay signed off.
      return;
    }

    // Remember who is signing on.
    this.startVisit(credentials, this.settings, false);
  }

  /**
   * Starts a visit.
   *
   * @param credentials The screen name and the password.
   * @param settings Where the servers are.
   * @param hasWorked Whether the password has worked before in this visit.
   * @returns The visit.
   */
  private startVisit(credentials: SignOnCommand, settings: ServerSettings, hasWorked: boolean): Visit {

    // Each server has its own names.
    const visit: Visit = { credentials, files: new AccountFiles(this.dataDirectory, settings.ircHost, normalizeScreenName(credentials.screenName)), settings };

    // Keep it.
    this.visit = createPresent(visit);

    // Show the progress.
    this.phase = "signing-on";

    // Start a new page.
    this.connectionLog = createPresent(new ConnectionLog());

    // Ask the doorman. Without a key, the first answer leads to the choice of a key.
    this.connect(visit, hasWorked && visit.files.hasVault());

    // Return it.
    return visit;
  }

  /**
   * Goes on with a visit after a crash.
   *
   * @param command What was remembered.
   * @returns A promise that resolves when the account is open.
   */
  private async resumeVisit(command: ResumeVisitCommand): Promise<void> {

    // End an earlier visit first.
    this.signOff(NO_PROBLEM);

    // Go to the server.
    const { files } = this.startVisit(command.credentials, command.settings, true);

    // The key is on this computer, so the windows do not have to wait for the server.
    if (files.hasVault()) {

      // Open the account.
      await this.unlockAccount();

      // Buddies still see the away message.
      this.withAccount((account) => this.withKeeper((keeper) => keeper.announceAway(account.changeAwayText(command.awayText))));
    }
  }

  /**
   * Tells the memory how to go on after a crash.
   *
   * @returns Nothing.
   */
  private updateMemory(): void {

    // Only a password that has worked is worth it.
    const resumption: Optional<ResumeVisitCommand> =
      this.visit.isPresent && this.keeper.isPresent && this.keeper.value.wasSignedOn
        ? createPresent({
            kind: "resume-visit",
            credentials: { ...this.visit.value.credentials, isRegistration: false, isByHand: false },
            settings: this.visit.value.settings,
            awayText: this.account.isPresent ? this.account.value.describeSelf().awayText : NOBODY.awayText,
          })
        : ABSENT;

    // Compare it with the last one.
    const resumptionText = JSON.stringify(resumption);

    // Most updates change nothing.
    if (resumptionText !== this.lastResumptionText) {

      // Remember it.
      this.lastResumptionText = resumptionText;

      // Tell it.
      this.rememberVisit(resumption);
    }
  }

  /**
   * Goes to the IRC server, and stays there until the person signs off.
   *
   * @param visit Who goes where.
   * @param hasWorked Whether the password has worked before in this visit.
   * @returns Nothing.
   */
  private connect(visit: Visit, hasWorked: boolean): void {

    // Take the visit apart.
    const { credentials, settings } = visit;

    // Go there, and pass everything on. The keeper remembers the server, so later changes in Setup do not move this visit.
    const keeper: ConnectionKeeper = new ConnectionKeeper(
      {
        server: { host: settings.ircHost, port: settings.ircPort },
        screenName: credentials.screenName,
        password: credentials.password,
        isRegistration: credentials.isRegistration,
        canNameExist: false,
        isByHand: credentials.isByHand,
        hasWorked,
      },
      {
        handleSignedOn: (isFirstTime) => this.processSignedOn(keeper, isFirstTime),
        handleGap: (problem, reason) => this.processGap(problem, reason),
        handlePlan: (nextAttemptAt) => this.changeLog((log) => log.notePlan(nextAttemptAt)),
        handlePersistence: (isPersistent) => this.changeLog((log) => log.notePersistence(isPersistent)),
        handleAttempt: () => this.changeLog((log) => log.noteAttempt()),
        handleSteadiness: (isSteady) => this.changeLog((log) => log.noteSteadiness(isSteady)),
        handleGivenUp: (problem) => this.signOff(problem),
        handleNotice: (senderName, text) => this.withAccount((account) => account.courier.processNotice(senderName, text)),
        handlePresence: (screenName, isOnline) => this.withAccount((account) => account.courier.processPresence(screenName, isOnline)),
      },
      this.rhythm,
    );

    // Keep it.
    this.keeper = createPresent(keeper);
  }

  /**
   * Writes into the log of the connection, and shows the change.
   *
   * @param action What to write.
   * @returns Nothing.
   */
  private changeLog(action: (log: ConnectionLog) => void): void {

    // The log exists during a visit.
    if (this.connectionLog.isPresent) {

      // Write.
      action(this.connectionLog.value);

      // Show it.
      this.scheduleUpdate();
    }
  }

  /**
   * Does something with the open account, if there is one.
   *
   * @param action What to do.
   * @returns Nothing.
   */
  private withAccount(action: (account: OpenAccount) => void): void {

    // The account opens after the connection.
    if (this.account.isPresent) {

      // Go on.
      action(this.account.value);
    }
  }

  /**
   * Goes on after the server has confirmed the password.
   *
   * @param keeper The keeper of the connection.
   * @param isFirstTime Whether this is the start of the visit, and not the end of a gap.
   * @returns Nothing.
   */
  private processSignedOn(keeper: ConnectionKeeper, isFirstTime: boolean): void {

    // The gap is over.
    this.changeLog((log) => log.noteConnected(Date.now()));

    // Nobody has to hear about it any more.
    this.clearTimers(this.longGapTimers);

    // After a gap, the account is still open.
    if (this.account.isPresent) {

      // Everything works again.
      this.phase = "online";

      // Nothing is known on a new connection.
      this.account.value.courier.meetEverybodyAgain();

      // Ask who is online.
      this.account.value.watchEverybody();

      // The new connection does not know the away message yet.
      keeper.announceAway(this.account.value.describeSelf().awayText);

      // Show the change.
      this.scheduleUpdate();
    } else if (isFirstTime) {

      // Nothing is wrong any more.
      this.problem = NO_PROBLEM;

      // Look for the key. A problem with the file must be visible.
      this.unlockAccount().catch((failure: unknown) => this.signOff(createProblem("The key on this computer cannot be read.", "none", { details: String(failure) })));
    }
  }

  /**
   * Looks for the key of the screen name on this computer.
   *
   * @returns A promise that resolves after the search.
   */
  private async unlockAccount(): Promise<void> {

    // The person can have signed off already.
    if (!this.visit.isPresent) {

      // Leave.
      return;
    }

    // Take the visit out of the optional.
    const visit = this.visit.value;

    // The password also opens the vault. This takes a moment.
    const seed = await visit.files.readSeed(visit.credentials.password);

    // The person can have signed off in the meantime.
    if (this.isCurrentVisit(visit)) {

      // Open the account, or ask for the key.
      this.continueWithSeed(seed, visit.credentials, visit.files);
    }
  }

  /**
   * Tells whether a visit is still the current one.
   *
   * @param visit The visit.
   * @returns True unless the person has signed off or on again.
   */
  private isCurrentVisit(visit: Visit): boolean {

    // Compare the objects themselves.
    return this.visit.isPresent && this.visit.value === visit;
  }

  /**
   * Opens the account, or asks the person for the key.
   *
   * @param seed The seed, or an absent value.
   * @param credentials The screen name and the password.
   * @param files The files of the screen name.
   * @returns Nothing.
   */
  private continueWithSeed(seed: Optional<Uint8Array>, credentials: SignOnCommand, files: AccountFiles): void {

    // Most of the time, the key is here.
    if (seed.isPresent) {

      // Open the account.
      this.openAccount(credentials, seed.value, files);
    } else {

      // This computer is new, or the password was changed on the server.
      this.phase = "choosing-key";
    }

    // Show the change.
    this.scheduleUpdate();
  }

  /**
   * Opens the account.
   *
   * @param credentials The screen name and the password.
   * @param seed The seed.
   * @param files The files of the screen name.
   * @returns Nothing.
   */
  private openAccount(credentials: SignOnCommand, seed: Uint8Array, files: AccountFiles): void {

    // Connect the account with the desk.
    const account = new OpenAccount(credentials.screenName, seed, files, this.settings, this.createHost());

    // Keep the account.
    this.account = createPresent(account);

    // The connection can be in a gap at this moment.
    this.phase = this.keeper.isPresent && this.keeper.value.isSignedOn ? "online" : "reconnecting";

    // Ask who is online.
    account.watchEverybody();

    // Start to exchange pages. A mistake in the program must be visible.
    account.postman.work().catch((failure: unknown) => this.emitNotice("Saving to Incordex has stopped. {problem}", { problem: String(failure) }));
  }

  /**
   * Creates what an account needs from the desk.
   *
   * @returns The connections between both.
   */
  private createHost(): AccountHost {

    // Every function uses the current connection.
    return {
      sendNotice: (accountName, text, urgency) => this.withKeeper((keeper) => keeper.sendNotice(accountName, text, urgency)),
      watchPeople: (screenNames) => this.withKeeper((keeper) => keeper.watchPeople(screenNames)),
      handleChange: () => this.scheduleUpdate(),
      handleConversationChange: (screenName) => this.markConversation(screenName),
      handleChime: (chime) => this.emitEvent({ kind: "chime", chime }),
      handleArrival: (screenName) => this.announceArrival(screenName),
      handleAwaited: (screenName) => this.emitEvent({ kind: "buddy-online", screenName: normalizeScreenName(screenName), spelledName: this.spellName(screenName) }),
      handleNotice: (text, values) => this.emitNotice(text, values),
      handleTyping: (accountName, isTyping) => this.emitEvent({ kind: "typing", screenName: accountName, isTyping }),
      doorPause: this.rhythm.doorPause,
      findNearNode: (leastHeight) => this.nodeKeeper.readAddress(leastHeight),
      nodeKeeper: this.nodeKeeper,
      handleUselessPictures: () => this.withKeeper((keeper) => keeper.dropLines("picture")),
    };
  }

  /**
   * Marks a chat as outdated.
   *
   * @param screenName The buddy.
   * @returns Nothing.
   */
  private markConversation(screenName: string): void {

    // Several changes share one update.
    this.outdatedConversations.add(normalizeScreenName(screenName));

    // Show the change soon.
    this.scheduleUpdate();
  }

  /**
   * Announces a message.
   *
   * @param screenName The buddy who wrote.
   * @returns Nothing.
   */
  private announceArrival(screenName: string): void {

    // The book knows what the person wants.
    const contact = this.account.isPresent ? this.account.value.contactBook.findContact(screenName) : ABSENT;

    // Some buddies have to be quiet.
    const isMuted = contact.isPresent && contact.value.isMuted;

    // Strangers must not open windows.
    const isRequest = contact.isPresent && !contact.value.isAccepted;

    // Open the window.
    this.emitEvent({ kind: "message-arrived", screenName: normalizeScreenName(screenName), spelledName: this.spellName(screenName), isMuted, isRequest, isRoom: contact.isPresent && contact.value.room.isPresent });

    // Ring the bell.
    if (!isMuted) {

      // Play the sound.
      this.emitEvent({ kind: "chime", chime: "message-in" });
    }
  }

  /**
   * Finds the name of a buddy for people to read.
   *
   * @param screenName The buddy.
   * @returns The nickname, or the screen name as the buddy spells it.
   */
  private spellName(screenName: string): string {

    // The book knows both.
    const contact = this.account.isPresent ? this.account.value.contactBook.findContact(screenName) : ABSENT;

    // Somebody new has only one name.
    return contact.isPresent ? nameContact(contact.value) : screenName;
  }

  /**
   * Creates a new key for the person.
   *
   * @returns A promise that resolves when the key is safe.
   */
  private async createKey(): Promise<void> {

    // The operating system supplies the randomness.
    await this.keepSeed(createSeed());

    // The words are the only way back, so show them at once.
    this.withAccount((account) => {

      // Remind the person until the words are confirmed.
      account.contactBook.noteWords(false);

      // Open the window with the words.
      this.emitEvent({ kind: "recovery-words", recoveryWords: account.recoveryWords, isNewKey: true });
    });
  }

  /**
   * Restores a key from its words.
   *
   * @param recoveryWords The words as typed.
   * @returns A promise that resolves when the key is safe.
   */
  private async restoreKey(recoveryWords: string): Promise<void> {

    // The checksum finds typing errors.
    const seed = decodeRecoveryWords(recoveryWords);

    // Ask again after a mistake.
    if (seed.isPresent) {

      // Keep the key.
      await this.keepSeed(seed.value);
    } else {

      // Explain the problem.
      this.problem = createProblem("These are not the right twenty-four words. Please check each word.");
    }
  }

  /**
   * Keeps a key on this computer, and opens the account.
   *
   * @param seed The seed.
   * @returns A promise that resolves when the account is open.
   */
  private async keepSeed(seed: Uint8Array): Promise<void> {

    // The windows offer this only in one phase.
    if (this.phase === "choosing-key" && this.visit.isPresent) {

      // Remember who asked, because locking takes a moment.
      const visit = this.visit.value;

      // A second click must not create a second key.
      this.phase = "signing-on";

      // Forget earlier mistakes.
      this.problem = NO_PROBLEM;

      // Show the progress.
      this.scheduleUpdate();

      // Lock the key with the password.
      await visit.files.writeSeed(seed, visit.credentials.password);

      // The person can have signed off in the meantime.
      if (this.isCurrentVisit(visit)) {

        // Open the account.
        this.openAccount(visit.credentials, seed, visit.files);
      }
    }
  }

  /**
   * Goes on after the connection has ended or an attempt has failed. The keeper tries again by itself.
   *
   * @param problem The problem for people.
   * @param reason The kind of the problem.
   * @returns Nothing.
   */
  private processGap(problem: Problem, reason: EndReason): void {

    // Setup shows all gaps.
    this.changeLog((log) => log.noteGap(problem, reason, Date.now()));

    // An open account survives a gap.
    if (this.account.isPresent) {

      // Show the change.
      this.phase = "reconnecting";

      // Nobody is known to be online.
      this.account.value.courier.forgetPresence();

      // Failed attempts belong to the same gap.
      if (this.longGapTimers.size === EMPTY_LENGTH) {

        // Most gaps are over long before this. The timer stays in the set, so that the person hears about it once.
        this.longGapTimers.add(setTimeout(() => this.emitEvent({ kind: "connection-lost" }), this.rhythm.longGap));
      }
    } else if (this.phase === "signing-on") {

      // Tell why it takes so long. Somebody who types recovery words is not disturbed.
      this.problem = problem;
    }

    // Show the change.
    this.scheduleUpdate();
  }

  /**
   * Signs off.
   *
   * @param problem Why, or no problem when the person wanted it.
   * @returns Nothing.
   */
  private signOff(problem: Problem): void {

    // Take the connection away first, so that its end is ignored.
    const oldKeeper = this.keeper;

    // The visit is over.
    this.keeper = ABSENT;

    // Say goodbye to the server.
    if (oldKeeper.isPresent) {

      // Buddies see the person leave, and nothing tries again.
      oldKeeper.value.signOff();
    }

    // Keep the state of the account.
    this.withAccount((account) => account.close());

    // Forget the keys.
    this.account = ABSENT;

    // The next account has other people.
    this.nodeKeeper.forgetNames();

    // Forget the password.
    this.visit = ABSENT;

    // Forget how the connection went.
    this.connectionLog = ABSENT;

    // Nobody waits for the server any more.
    this.clearTimers(this.longGapTimers);

    // Show the sign-on window.
    this.phase = "signed-off";

    // Explain what went wrong.
    this.problem = problem;

    // Show the change.
    this.scheduleUpdate();
  }

  /**
   * Asks both servers whether they fit.
   *
   * @param settings Where they are.
   * @returns A promise that resolves when the windows know the result.
   */
  private async testServers(settings: ServerSettings): Promise<void> {

    // Ask both at the same time.
    const [ircProblem, nodeProblem] = await Promise.all([testIrcServer({ host: settings.ircHost, port: settings.ircPort }), testNode({ host: settings.nodeHost, port: settings.nodePort })]);

    // Only the window with the test looks at it.
    this.emitEvent({ kind: "servers-tested", ircProblem, nodeProblem });
  }

  /**
   * Changes where the servers are.
   *
   * @param settings The new settings.
   * @returns Nothing.
   */
  private changeSettings(settings: ServerSettings): void {

    // Keep the settings. They count from the next sign-on.
    this.settings = settings;

    // Keep them for the next start too.
    writeSettings(this.dataDirectory, settings);

    // Somebody who has never got in may have corrected the address.
    if (this.phase === "signing-on" && this.visit.isPresent && this.keeper.isPresent && !this.keeper.value.wasSignedOn) {

      // Try the new one.
      this.signOn(this.visit.value.credentials);
    }
  }

  /**
   * Stops timers.
   *
   * @param timers The timers.
   * @returns Nothing.
   */
  private clearTimers(timers: Set<NodeJS.Timeout>): void {

    // Stop each timer, and leave it out from now on.
    timers.forEach((timer) => {

      // Stop it.
      clearTimeout(timer);

      // Forget it.
      timers.delete(timer);
    });
  }

  /**
   * Tells the windows soon what has changed.
   *
   * @returns Nothing.
   */
  private scheduleUpdate(): void {

    // Several changes share one update.
    if (this.updateTimers.size === EMPTY_LENGTH) {

      // Wait for more changes.
      this.updateTimers.add(setTimeout(() => this.update(), UPDATE_PAUSE_IN_MILLISECONDS));
    }
  }

  /**
   * Tells the windows what has changed.
   *
   * @returns Nothing.
   */
  private update(): void {

    // The next change starts a new timer.
    this.clearTimers(this.updateTimers);

    // A crash can come at any time.
    this.updateMemory();

    // The place of messages can change without the book.
    this.withAccount((account) => this.emitConversations(account));

    // Everything is shown now.
    this.outdatedConversations.clear();

    // New pictures come before the state that names them.
    this.withAccount((account) => this.emitNewPictures(account));

    // The own node holds what these people save.
    this.withAccount((account) => this.nodeKeeper.changePeople(normalizeScreenName(account.screenName), listNodePeople(account)));

    // The deposit may be ready for the next step.
    this.withAccount((account) => this.runSlowly(account.depositKeeper.look()));

    // Describe the state.
    const snapshotText = JSON.stringify(this.createSnapshot());

    // Do not repeat the same state.
    if (snapshotText !== this.lastSnapshotText) {

      // Send the new one.
      this.emitSnapshot();
    }
  }

  /**
   * Sends the messages of outdated chats.
   *
   * @param account The open account.
   * @returns Nothing.
   */
  private emitConversations(account: OpenAccount): void {

    // Each chat has its own event.
    this.outdatedConversations.forEach((screenName) => this.emitConversation(account, screenName));
  }

  /**
   * Sends the messages of one chat.
   *
   * @param account The open account.
   * @param screenName The buddy.
   * @returns Nothing.
   */
  private emitConversation(account: OpenAccount, screenName: string): void {

    // Look into the book.
    const contact = account.contactBook.findContact(screenName);

    // The buddy may be gone.
    if (contact.isPresent) {

      // Send all messages, which is simple and still fast.
      this.emitEvent({ kind: "conversation", screenName, ...createMessageViews(contact.value, account.postman.readView().postedIdentifiers, listWaitingIdentifiers(account.contactBook.readState().waitingFiles), this.fullHistories.has(screenName)), draft: contact.value.draft });
    }
  }

  /**
   * Sends the pictures when they are different from the last time.
   *
   * @param account The open account.
   * @returns Nothing.
   */
  private emitNewPictures(account: OpenAccount): void {

    // Most changes have nothing to do with pictures.
    if (JSON.stringify(createPictureViews(account.contactBook.readState())) !== this.lastPicturesText) {

      // Send all of them, because there are only a few.
      this.emitPictures(account);
    }
  }

  /**
   * Sends all pictures.
   *
   * @param account The open account.
   * @returns Nothing.
   */
  private emitPictures(account: OpenAccount): void {

    // Collect them.
    const pictures = createPictureViews(account.contactBook.readState());

    // Remember them.
    this.lastPicturesText = JSON.stringify(pictures);

    // Send them.
    this.emitEvent({ kind: "pictures", pictures });
  }

  /**
   * Sends the whole state.
   *
   * @returns Nothing.
   */
  private emitSnapshot(): void {

    // Describe the state.
    const snapshot = this.createSnapshot();

    // Remember it.
    this.lastSnapshotText = JSON.stringify(snapshot);

    // Send it.
    this.emitEvent({ kind: "snapshot", snapshot });
  }

  /**
   * Describes the state.
   *
   * @returns The snapshot.
   */
  private createSnapshot(): DeskSnapshot {

    // These parts are always known.
    const commonParts = { phase: this.phase, connection: this.connectionLog.isPresent ? this.connectionLog.value.readView() : NO_CONNECTION, problem: this.problem, hasLockedKey: this.visit.isPresent && this.visit.value.files.hasVault(), settings: this.settings, node: this.nodeKeeper.readView(this.account.isPresent ? this.account.value.depositKeeper.readFoundText() : NOTHING_FOUND) };

    // The rest needs an open account.
    return this.account.isPresent
      ? { ...commonParts, ...this.describeAccount(this.account.value) }
      : { ...commonParts, self: { ...NOBODY, screenName: this.readVisitorName() }, buddies: [], groupNames: [], archive: UNKNOWN_ARCHIVE };
  }

  /**
   * Reads the name of the person who is signing on.
   *
   * @returns The name, or an empty text.
   */
  private readVisitorName(): string {

    // Before the sign-on, there is nobody.
    return this.visit.isPresent ? this.visit.value.credentials.screenName : NOBODY.screenName;
  }

  /**
   * Describes the open account.
   *
   * @param account The account.
   * @returns The parts of the snapshot that belong to it.
   */
  private describeAccount(account: OpenAccount): Pick<DeskSnapshot, "self" | "buddies" | "groupNames" | "archive"> {

    // Read the people once.
    const { contacts } = account.contactBook.readState();

    // Read the postman once.
    const { state, blockHeight, balance } = account.postman.readView();

    // Translate everything for the windows.
    return {
      self: account.describeSelf(),
      buddies: createBuddyViews(contacts, account.courier, account.identity.keyCard),
      groupNames: listGroupNames(account.contactBook.readState()),
      archive: { state, blockHeight, balanceText: formatCoins(balance), walletAddress: account.archiveClient.walletAddress, waitingMessageCount: countWaitingMessages(contacts) },
    };
  }
}
