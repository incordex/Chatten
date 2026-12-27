/**
 * Tests the whole desk with a real IRC server and a real Incordex node.
 *
 * The tests need the Ergo IRC server. Set ERGO_PATH to its program, otherwise they are skipped.
 */

// The test runner, the world and the desk.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Desk, STANDARD_DESK_RHYTHM } from "@chatten/desk";
import type { BuddyView, DeskCommand, DeskEvent, DeskSnapshot, MessageView, PictureView, ReactionView, RewardView, RoomMemberView } from "@chatten/desk-protocol";
import { NO_PROBLEM } from "@chatten/foundation";
import { encodePicture, NO_PICTURE, PICTURE_SIDE_LENGTH, PLAIN_STYLE } from "@chatten/messages";
import { createTestPicture, ERGO_PATH, type IncordexWorld, type IrcWorld, LOCAL_HOST, startIncordexWorld, startIrcWorld } from "@chatten/test-world";
import { createPresent, findFirst, readElement } from "@incordex/primitives";
import { encodeAddress } from "@incordex/wallet";

/** Every test takes less time than this. */
const TEST_LIMIT_IN_MILLISECONDS = 60_000;

/** Doors close sooner than in the finished program. */
const DOOR_PAUSE_IN_MILLISECONDS = 100;

/** The pause between two looks at the state. */
const LOOK_PAUSE_IN_MILLISECONDS = 50;

/** An empty wallet. */
const NO_COINS_TEXT = "0";

/** So long, the diary needs for its way into a block. */
const DIARY_PAUSE_IN_MILLISECONDS = 6_000;

/** The longest wait for one thing. */
const WAITING_LIMIT_IN_MILLISECONDS = 20_000;

/** The position of the only element. */
const FIRST_POSITION = 0;

/** The password of everybody in the test. */
const PASSWORD = "correct-horse-battery-staple";

/** The warning level after one warning. */
const ONE_WARNING = 10;

/** The height of a message that is not in a block. */
const NO_BLOCK = 0;

/** Fills the picture of the first person. */
const ALICE_FILLING = 1;

/** Fills the picture of the second person. */
const BOB_FILLING = 2;

/** The picture of the first person. */
const ALICE_PICTURE = encodePicture(createTestPicture(PICTURE_SIDE_LENGTH, ALICE_FILLING));

/** The picture of the second person. */
const BOB_PICTURE = encodePicture(createTestPicture(PICTURE_SIDE_LENGTH, BOB_FILLING));

/** Two messages in a chat. */
const TWO_MESSAGES = 2;

/** Bob's long text, his reaction, and taking it back. */
const WAITING_COUNT = 3;

/** The length of a list with one message. */
const ONE_MESSAGE = 1;

/** Whether the IRC server is installed. */
const hasIrcServer = ERGO_PATH !== "";

/** The running Incordex node. The first element is the only one. */
const incordexWorlds: IncordexWorld[] = [];

/** The running IRC server. The first element is the only one. */
const ircWorlds: IrcWorld[] = [];

/** How many events a failed test shows. */
const SHOWN_EVENT_COUNT = 5;

/** The length of the long text. */
const LONG_TEXT_LENGTH = 1_000;

/** A text that needs several lines on IRC. */
const LONG_TEXT = "ä".repeat(LONG_TEXT_LENGTH);

/** A file that needs two parts. */
const LARGE_FILE_BYTE_LENGTH = 600_000;

/** Fills the large file. */
const LARGE_FILE_FILLING = 7;

/** Starts the own node as a second process, exactly as during development. */
const NODE_PROGRAM = [process.execPath, fileURLToPath(new URL("../../desk-application/source/main.ts", import.meta.url)), "node"];

/** More space than any test needs. */
const NODE_SPACE_IN_MEGABYTES = 100;

/** The usual port for others. Nobody uses it here. */
const NODE_SHARING_PORT = 7_333;

/** The first deposit in coins. */
const SMALL_DEPOSIT = "2";

/** The second deposit in coins. */
const LARGER_DEPOSIT = "5";

/** More coins than both deposits and all fees need. */
const ENOUGH_COINS = 8;

/** All fees for the way in and out together are lower. */
const HIGHEST_FEES = 0.01;

/** The length of an address without its checksum. */
const ADDRESS_BYTE_LENGTH = 32;

/** No held piece takes part in the draws. */
const NO_PIECES = 0;

/** Nothing was won yet. */
const NO_WINS = 0;

/** One person with a desk of their own. */
class Person {

  /** Everything that the windows would see. */
  readonly events: DeskEvent[] = [];

  /** The files of the person. */
  readonly directory = mkdtempSync(join(tmpdir(), "chatten-person-"));

  /** The desk. */
  readonly desk = new Desk(
    this.directory,
    (event) => this.events.push(event),
    { ...STANDARD_DESK_RHYTHM, doorPause: DOOR_PAUSE_IN_MILLISECONDS },
    () => {

      // Nobody starts these desks again.
    },
    createPresent(NODE_PROGRAM),
  );

  /** The screen name. */
  readonly screenName: string;

  /**
   * Creates a person.
   *
   * @param screenName The screen name.
   */
  constructor(screenName: string) {

    // Keep the name.
    this.screenName = screenName;
  }

  /**
   * Carries out a command.
   *
   * @param command The command.
   * @returns A promise that resolves when the command is done.
   */
  run(command: DeskCommand): Promise<void> {

    // The desk does the work.
    return this.desk.executeCommand(command);
  }

  /**
   * Reads the newest state.
   *
   * @returns The state.
   */
  readSnapshot(): DeskSnapshot {

    // Search from the end.
    const snapshotEvent = findFirst(this.events.toReversed(), (event) => event.kind === "snapshot");

    // A test only asks after the first event.
    if (!snapshotEvent.isPresent || snapshotEvent.value.kind !== "snapshot") {

      // Stop the test.
      throw new Error("There is no snapshot yet.");
    }

    // Return the state alone.
    return snapshotEvent.value.snapshot;
  }

  /**
   * Reads the messages of a chat.
   *
   * @param buddyName The buddy.
   * @returns The messages, or an empty list.
   */
  readMessages(buddyName: string): readonly MessageView[] {

    // Search from the end.
    const conversationEvent = findFirst(this.events.toReversed(), (event) => event.kind === "conversation" && event.screenName === buddyName.toLowerCase());

    // Before the first message, there is no event.
    return conversationEvent.isPresent && conversationEvent.value.kind === "conversation" ? conversationEvent.value.messages : [];
  }

  /**
   * Waits until something is true.
   *
   * @param description What the test waits for.
   * @param condition The condition.
   * @param startTime When the waiting started.
   * @returns A promise that resolves when the condition holds.
   */
  async waitUntil(description: string, condition: () => boolean, startTime: number = Date.now()): Promise<void> {

    // Do not wait forever.
    if (Date.now() - startTime > WAITING_LIMIT_IN_MILLISECONDS) {

      // Show what the person sees.
      throw new Error(`${this.screenName} waited too long: ${description}. ${JSON.stringify(this.events.slice(-SHOWN_EVENT_COUNT))}`);
    }

    // Look again after a pause.
    if (this.events.length === FIRST_POSITION || !condition()) {

      // Give the others some time.
      await Bun.sleep(LOOK_PAUSE_IN_MILLISECONDS);

      // Look again.
      return this.waitUntil(description, condition, startTime);
    }
  }

  /**
   * Signs on and waits for the answer of the server.
   *
   * @param isRegistration Whether the screen name is new.
   * @param incordexWorld The network of Incordex.
   * @returns A promise that resolves after the answer.
   */
  async signOn(isRegistration: boolean, incordexWorld = readElement(incordexWorlds, FIRST_POSITION)): Promise<void> {

    // Use the servers of the test.
    await this.run({
      kind: "change-settings",
      settings: { ircHost: LOCAL_HOST, ircPort: readElement(ircWorlds, FIRST_POSITION).port, nodeHost: LOCAL_HOST, nodePort: incordexWorld.port },
    });

    // Ask the doorman.
    await this.run({ kind: "sign-on", screenName: this.screenName, password: PASSWORD, isRegistration, isByHand: true });

    // Wait for the update.
    await this.waitUntil("signing on starts", () => this.readSnapshot().phase !== "signed-off" || this.readSnapshot().problem.text !== "");

    // Wait for the answer.
    await this.waitUntil("signing on ends", () => this.readSnapshot().phase !== "signing-on");
  }

  /**
   * Uses the node of another network.
   *
   * @param incordexWorld The network.
   * @returns A promise that resolves when the person is online again.
   */
  async moveTo(incordexWorld: IncordexWorld): Promise<void> {

    // The settings count from the next visit on.
    await this.run({ kind: "sign-off" });

    // The IRC server stays.
    await this.signOn(false, incordexWorld);

    // Wait until everything is open.
    await this.waitUntil("being online again", () => this.readSnapshot().phase === "online");
  }

  /**
   * Creates a screen name and a key.
   *
   * @returns A promise that resolves when the person is online.
   */
  async join(): Promise<void> {

    // Create the screen name.
    await this.signOn(true);

    // This computer has no key yet.
    expect(this.readSnapshot()).toMatchObject({ phase: "choosing-key", problem: NO_PROBLEM });

    // Create the key.
    await this.run({ kind: "create-key" });

    // Wait until everything is open.
    await this.waitUntil("being online", () => this.readSnapshot().phase === "online");
  }

  /**
   * Reads the unfinished message to a buddy.
   *
   * @param buddyName The buddy.
   * @returns The words so far.
   */
  readDraft(buddyName: string): string {

    // The newest event counts.
    const conversationEvent = findFirst(this.events.toReversed(), (event) => event.kind === "conversation" && event.screenName === buddyName.toLowerCase());

    // Without an event, there is no draft.
    return conversationEvent.isPresent && conversationEvent.value.kind === "conversation" ? conversationEvent.value.draft : "";
  }

  /**
   * Reads the recovery words that were shown most recently.
   *
   * @returns The words, or an empty text after a wrong password.
   */
  readLastWords(): string {

    // The newest event counts.
    const wordsEvent = findFirst(this.events.toReversed(), (event) => event.kind === "recovery-words");

    // Without an event, there are no words.
    return wordsEvent.isPresent && wordsEvent.value.kind === "recovery-words" ? wordsEvent.value.recoveryWords : "";
  }

  /**
   * Reads how a buddy appears.
   *
   * @param buddyName The buddy.
   * @returns The presence, or an empty text for an unknown buddy.
   */
  readPresence(buddyName: string): string {

    // Search the list.
    const buddy = findFirst(this.readSnapshot().buddies, (view) => view.screenName.toLowerCase() === buddyName.toLowerCase());

    // Unknown people have no presence.
    return buddy.isPresent ? buddy.value.presence : "";
  }

  /**
   * Reads the first buddy on the list.
   *
   * @returns The buddy.
   */
  readFirstBuddy(): BuddyView {

    // The test adds this buddy first.
    return readElement(this.readSnapshot().buddies, FIRST_POSITION);
  }

  /**
   * Tells whether the windows can draw the picture of the first buddy.
   *
   * @param picture The expected picture.
   * @returns True when the state names the picture and the windows have it.
   */
  hasBuddyPicture(picture: string): boolean {

    // The picture comes in an event of its own.
    return this.readPictures().some((view) => view.pictureName === this.readFirstBuddy().pictureName && view.pictureAddress.endsWith(picture));
  }

  /**
   * Reads all pictures that the windows have received.
   *
   * @returns The pictures. They can repeat.
   */
  readPictures(): readonly PictureView[] {

    // Leave out all other events.
    return this.events.flatMap((event) => (event.kind === "pictures" ? event.pictures : []));
  }

  /**
   * Asks for a photo until it has arrived.
   *
   * @param buddyName The chat.
   * @param identifier The message with the photo.
   * @returns A promise that resolves when the window can draw it.
   */
  async waitForPhoto(buddyName: string, identifier: string): Promise<void> {

    // Forget older answers.
    const firstEvent = this.events.length;

    // Ask for it, as the window does.
    await this.run({ kind: "load-photo", screenName: buddyName, identifier });

    // Wait for the answer.
    await this.waitUntil("an answer about the photo", () => this.readPhotoAnswer(firstEvent) !== "");

    // A block takes some time.
    if (this.readPhotoAnswer(firstEvent) === "late") {

      // Do not ask all the time.
      await Bun.sleep(LOOK_PAUSE_IN_MILLISECONDS);

      // Ask again.
      return this.waitForPhoto(buddyName, identifier);
    }

    // The window draws it now.
    expect(this.readPhotoAnswer(firstEvent)).toBe("shown");
  }

  /**
   * Reads the answer to a question about a photo.
   *
   * @param firstEvent The position of the first event that counts.
   * @returns The outcome, or an empty text.
   */
  private readPhotoAnswer(firstEvent: number): string {

    // Look only at new events.
    const answer = findFirst(this.events.slice(firstEvent), (event) => event.kind === "photo-loaded");

    // The answer may be on its way.
    return answer.isPresent && answer.value.kind === "photo-loaded" ? answer.value.outcome : "";
  }

  /**
   * Reads the typing signs that have arrived.
   *
   * @returns The signs in order.
   */
  readTypingSigns(): readonly boolean[] {

    // Leave out all other events.
    return this.events.flatMap((event) => (event.kind === "typing" ? [event.isTyping] : []));
  }

  /**
   * Tells whether a new message has rung the bell.
   *
   * @returns True when a message has arrived.
   */
  hasHeardBell(): boolean {

    // Search all events.
    return this.events.some((event) => event.kind === "message-arrived");
  }

  /**
   * Reads the recovery words that the desk has shown.
   *
   * @returns The words.
   */
  readRecoveryWords(): string {

    // They are shown right after the key was created.
    const wordsEvent = findFirst(this.events, (event) => event.kind === "recovery-words");

    // The test needs them.
    return wordsEvent.isPresent && wordsEvent.value.kind === "recovery-words" ? wordsEvent.value.recoveryWords : "";
  }

  /**
   * Receives the rewards of the node until there are some coins.
   *
   * @returns A promise that resolves when pages can be paid.
   */
  async earnCoins(): Promise<void> {

    // Every new block belongs to this person from now on.
    readElement(incordexWorlds, FIRST_POSITION).mineFor(this.readSnapshot().archive.walletAddress);

    // Wait for the first coins.
    await this.waitUntil("coins", () => this.readSnapshot().archive.balanceText !== NO_COINS_TEXT);
  }

  /**
   * Switches the own node on or off.
   *
   * @param isSwitchedOn Whether it runs.
   * @returns A promise that resolves when the desk knows it.
   */
  switchNode(isSwitchedOn: boolean): Promise<void> {

    // The full node of the test answers light clients too.
    return this.run({
      kind: "change-node-settings",
      nodeSettings: { isSwitchedOn, lightHost: LOCAL_HOST, lightPort: readElement(incordexWorlds, FIRST_POSITION).lightPort, spaceInMegabytes: NODE_SPACE_IN_MEGABYTES, isSharing: false, sharingPort: NODE_SHARING_PORT },
    });
  }

  /**
   * Reads how the deposit of the own node is.
   *
   * @returns The deposit and its rewards.
   */
  readRewards(): RewardView {

    // The windows get the same.
    return this.readSnapshot().node.rewards;
  }

  /**
   * Tells whose data the own node holds.
   *
   * @returns The names of everybody with at least one byte.
   */
  readHeldNames(): readonly string[] {

    // A new buddy has nothing yet.
    return this.readSnapshot().node.people.flatMap((person) => (person.heldByteLength > FIRST_POSITION ? [person.screenName] : []));
  }

  /**
   * Reads which room has opened most recently.
   *
   * @returns The name of the room, or an empty text.
   */
  readOpenedRoom(): string {

    // Search from the end.
    const roomEvent = findFirst(this.events.toReversed(), (event) => event.kind === "room-opened");

    // Before the first room, there is no event.
    return roomEvent.isPresent && roomEvent.value.kind === "room-opened" ? roomEvent.value.screenName : "";
  }

  /**
   * Reacts to the first line of a room.
   *
   * @param roomName The room.
   * @returns A promise that resolves when the desk has taken the reaction.
   */
  praiseFirstLine(roomName: string): Promise<void> {

    // Leave out what only tells about the room.
    const firstLine = readElement(selectWords(this.readMessages(roomName)), FIRST_POSITION);

    // Everybody likes it.
    return this.run({ kind: "react", screenName: roomName, reference: firstLine.message.identifier, emoji: "👍" });
  }

  /**
   * Waits for an invitation, and accepts it.
   *
   * @param buddyName The buddy who invites.
   * @returns A promise that resolves when the room is open.
   */
  async acceptInvitation(buddyName: string): Promise<void> {

    // The invitation is a message.
    await this.waitUntil("an invitation", () => this.readMessages(buddyName).some((view) => view.message.kind === "invitation"));

    // The newest message is the invitation.
    await this.run({ kind: "join-room", screenName: buddyName, identifier: readElement(this.readMessages(buddyName).toReversed(), FIRST_POSITION).message.identifier });

    // The window opens.
    await this.waitUntil("the room", () => this.readOpenedRoom() !== "");
  }

  /**
   * Reads the lines of a room.
   *
   * @param roomName The room.
   * @returns The lines with the names of their writers.
   */
  readRoomLines(roomName: string): readonly string[] {

    // Everything else in the room is no line.
    return listLines(this.readMessages(roomName));
  }

  /**
   * Becomes the buddy of somebody, and waits for the key.
   *
   * @param buddyName The buddy.
   * @returns A promise that resolves when both can seal messages.
   */
  async befriend(buddyName: string): Promise<void> {

    // Put the buddy on the list.
    await this.run({ kind: "add-buddy", screenName: buddyName, groupName: "Buddies" });

    // The key arrives over IRC.
    await this.waitUntil("the key of a buddy", () => this.readSnapshot().buddies.some((view) => view.screenName === buddyName && view.hasKey));
  }

  /**
   * Writes a message.
   *
   * @param buddyName The receiver.
   * @param text The words.
   * @returns A promise that resolves when the desk has taken the message.
   */
  write(buddyName: string, text: string): Promise<void> {

    // The look does not matter here.
    return this.run({ kind: "send-message", screenName: buddyName, text, style: PLAIN_STYLE, reference: "" });
  }
}

/**
 * Selects the messages with words.
 *
 * @param messages The messages.
 * @returns The messages in the same order.
 */
function selectWords(messages: readonly MessageView[]): readonly MessageView[] {

  // Leave out invitations and news about the room.
  return messages.filter((view) => view.message.kind === "text");
}

/**
 * Lists who wrote words, and which words.
 *
 * @param messages The messages.
 * @returns Lines such as "Mila: Hello". Own lines have no name.
 */
function listLines(messages: readonly MessageView[]): readonly string[] {

  // Leave out what only tells about the room itself.
  return messages.flatMap((view) => (view.message.kind === "text" ? [`${view.writerName}: ${view.message.text}`] : []));
}

/**
 * Lists all reactions.
 *
 * @param messages The messages.
 * @returns The reactions to all of them.
 */
function listReactions(messages: readonly MessageView[]): readonly ReactionView[] {

  // Every message has a list of its own.
  return messages.flatMap((view) => view.reactions);
}

/**
 * Lists everybody who reacted to messages.
 *
 * @param messages The messages.
 * @returns The names. The person at this computer is not among them.
 */
function listReactingNames(messages: readonly MessageView[]): readonly string[] {

  // Every emoji has a list of its own.
  return listReactions(messages).flatMap((reaction) => reaction.writerNames);
}

/**
 * Lists the members of all rooms.
 *
 * @param buddies The buddies and the rooms.
 * @returns The members.
 */
function listMembers(buddies: readonly BuddyView[]): readonly RoomMemberView[] {

  // Buddies have no members.
  return buddies.flatMap((buddy) => buddy.members);
}

/**
 * Lists everybody who has left a room.
 *
 * @param buddies The buddies and the rooms.
 * @returns The names.
 */
function listGoneNames(buddies: readonly BuddyView[]): readonly string[] {

  // The seat stays.
  return listMembers(buddies).flatMap((member) => (member.hasLeft ? [member.screenName] : []));
}

/**
 * Lists the words of messages.
 *
 * @param messages The messages.
 * @returns The words in order.
 */
function listTexts(messages: readonly MessageView[]): readonly string[] {

  // Leave out everything else.
  return messages.map((view) => view.message.text);
}

/**
 * Tells whether all messages are permanent.
 *
 * @param messages The messages.
 * @returns True when each one is in a block.
 */
function areAllPermanent(messages: readonly MessageView[]): boolean {

  // Check each message.
  return messages.every((view) => view.state === "permanent" && view.blockHeight > NO_BLOCK);
}

/**
 * Reads all files below a directory as one text.
 *
 * @param directory The directory.
 * @returns The content of all files.
 */
function readAllFiles(directory: string): string {

  // The native function lists the files of all directories below.
  return readdirSync(directory, { recursive: true, withFileTypes: true }).map((entry) => (entry.isFile() ? readFileSync(join(entry.parentPath, entry.name), "latin1") : "")).join("");
}

// Start the servers once for all tests.
beforeAll(async () => {

  // Without the IRC server, all tests are skipped.
  if (hasIrcServer) {

    // Start both servers.
    ircWorlds.push(await startIrcWorld());

    // The node waits for an address before it mines.
    incordexWorlds.push(await startIncordexWorld());
  }
});

// End the servers.
afterAll(() => {

  // Both kinds of servers close in the same way.
  [...ircWorlds, ...incordexWorlds].forEach((server) => server.close());
});

// The IRC server decides who somebody is.
test.skipIf(!hasIrcServer)("nobody signs on with a wrong password or a taken name", async () => {

  // Create a screen name.
  const owner = new Person("Doorman1");

  // Sign on for the first time.
  await owner.join();

  // Somebody else wants the same name.
  const intruder = new Person("Doorman1");

  // The name is taken.
  await intruder.signOn(true);

  // The server explains why.
  expect(intruder.readSnapshot().phase).toBe("signed-off");

  // There is a reason.
  expect(intruder.readSnapshot().problem.text).not.toBe("");

  // Guess a password.
  await intruder.run({ kind: "sign-on", screenName: "Doorman1", password: "guess", isRegistration: false, isByHand: true });

  // The server refuses it.
  await intruder.waitUntil("the refusal", () => intruder.readSnapshot().problem.text.includes("wrong"));

  // Leave.
  owner.desk.close();
}, TEST_LIMIT_IN_MILLISECONDS);

// The main story of Chatten.
test.skipIf(!hasIrcServer)("two buddies chat live and offline, and the recovery words bring everything back", async () => {

  // Two people meet.
  const alice = new Person("Alice");

  // The second person.
  const bob = new Person("Bob");

  // Both create a screen name.
  await Promise.all([alice.join(), bob.join()]);

  // Alice's wallet receives the rewards of the miner.
  readElement(incordexWorlds, FIRST_POSITION).mineFor(alice.readSnapshot().archive.walletAddress);

  // Alice adds Bob.
  await alice.run({ kind: "add-buddy", screenName: "Bob", groupName: "Buddies" });

  // Alice sees Bob.
  await alice.waitUntil("Bob is online", () => alice.readPresence("Bob") === "online" && alice.readFirstBuddy().hasKey);

  // A half-written message waits for the next window.
  await alice.run({ kind: "keep-draft", screenName: "Bob", text: "dear bob, I" });

  // The window reads it together with the chat.
  await alice.waitUntil("the draft", () => alice.readDraft("Bob") === "dear bob, I");

  // New words are visible without the password until they are confirmed.
  await alice.run({ kind: "confirm-words" });

  // From now on, a wrong password shows nothing.
  await alice.run({ kind: "reveal-words", password: "guess" });

  // The window would ask again.
  expect(alice.readLastWords()).toBe("");

  // The owner knows the password.
  await alice.run({ kind: "reveal-words", password: PASSWORD });

  // The words are the same as in the beginning.
  expect(alice.readLastWords()).toBe(alice.readRecoveryWords());

  // A problem goes to the window that has caused it.
  await alice.desk.executeCommand({ kind: "add-buddy", screenName: "no name", groupName: "Buddies" }, "add-buddy");

  // Other windows stay quiet.
  expect(alice.events).toContainEqual({ kind: "notice", text: '"{name}" is not a screen name.', values: { name: "no name" }, windowLabel: "add-buddy" });

  // Alice writes before Bob has added her.
  await alice.write("Bob", "hey bob :-)");

  // Bob gets the message at once, long before the next block.
  await bob.waitUntil("the live message", () => listTexts(bob.readMessages("Alice")).includes("hey bob :-)"));

  // Bob has not decided about the stranger yet.
  expect(bob.readFirstBuddy()).toMatchObject({ isRequest: true, unreadCount: 1 });

  // Alice does not learn whether the message has arrived.
  expect(readElement(alice.readMessages("Bob"), FIRST_POSITION).receipt).toBe("none");

  // Bob wants to talk.
  await bob.run({ kind: "accept-buddy", screenName: "Alice" });

  // Alice picks a picture while Bob is online.
  await alice.run({ kind: "set-picture", picture: ALICE_PICTURE });

  // Bob's window can draw it.
  await bob.waitUntil("the picture of Alice", () => bob.hasBuddyPicture(ALICE_PICTURE));

  // Bob picks one too.
  await bob.run({ kind: "set-picture", picture: BOB_PICTURE });

  // Alice sees it.
  await alice.waitUntil("the picture of Bob", () => alice.hasBuddyPicture(BOB_PICTURE));

  // Bob starts to write, and stops again.
  await bob.run({ kind: "typing", screenName: "Alice", isTyping: true });

  // Nothing remains of the attempt.
  await bob.run({ kind: "typing", screenName: "Alice", isTyping: false });

  // Alice has seen both.
  await alice.waitUntil("the typing signs", () => alice.readTypingSigns().join() === [true, false].join());

  // Bob adds Alice.
  await bob.run({ kind: "add-buddy", screenName: "alice", groupName: "Family" });

  // Bob answers with a long text, which needs several lines on IRC.
  await bob.write("Alice", LONG_TEXT);

  // Alice gets it in one piece.
  await alice.waitUntil("the long answer", () => listTexts(alice.readMessages("Bob")).includes(LONG_TEXT));

  // Alice's own message has arrived at Bob, but he has not read it.
  await alice.waitUntil("the receipt", () => readElement(alice.readMessages("Bob"), FIRST_POSITION).receipt === "delivered");

  // Bob's list shows that something is new.
  expect(bob.readFirstBuddy().unreadCount).toBe(ONE_MESSAGE);

  // Bob looks at the chat.
  await bob.run({ kind: "mark-read", screenName: "Alice", isBuddyTold: true });

  // Alice sees it.
  await alice.waitUntil("the second receipt", () => readElement(alice.readMessages("Bob"), FIRST_POSITION).receipt === "read");

  // Nothing is new any more.
  expect(bob.readFirstBuddy().unreadCount).toBe(FIRST_POSITION);

  // Bob likes the message.
  await bob.run({ kind: "react", screenName: "Alice", reference: readElement(bob.readMessages("Alice"), FIRST_POSITION).message.identifier, emoji: "🎉" });

  // Alice sees the emoji below her message, and not as a line of its own.
  await alice.waitUntil("the reaction", () => readElement(alice.readMessages("Bob"), FIRST_POSITION).reactions.length === ONE_MESSAGE && alice.readMessages("Bob").length === TWO_MESSAGES);

  // Bob takes it back.
  await bob.run({ kind: "react", screenName: "Alice", reference: readElement(bob.readMessages("Alice"), FIRST_POSITION).message.identifier, emoji: "" });

  // It is gone.
  await alice.waitUntil("no reaction", () => readElement(alice.readMessages("Bob"), FIRST_POSITION).reactions.length === FIRST_POSITION);

  // The cabinet is built and the message is kept.
  await alice.waitUntil("a permanent message", () => areAllPermanent(alice.readMessages("Bob").slice(FIRST_POSITION, ONE_MESSAGE)));

  // Bob has no coins, so his message waits.
  expect(bob.readSnapshot().archive).toMatchObject({ state: "needs-postage", waitingMessageCount: WAITING_COUNT });

  // Alice gives him some.
  await alice.run({ kind: "send-postage", screenName: "Bob", amountText: "2.5" });

  // Now Bob's message is kept too.
  await bob.waitUntil("Bob's permanent message", () => bob.readSnapshot().archive.waitingMessageCount === FIRST_POSITION && areAllPermanent(bob.readMessages("Alice")));

  // Bob goes away from the computer.
  await bob.run({ kind: "set-away", awayText: "brb, dinner" });

  // Alice sees the away message.
  await alice.waitUntil("the away message", () => alice.readPresence("Bob") === "away" && alice.readFirstBuddy().awayText === "brb, dinner");

  // Alice warns Bob for his long text.
  await alice.run({ kind: "warn", screenName: "Bob" });

  // The level goes up.
  await bob.waitUntil("the warning", () => bob.readSnapshot().self.warningLevel === ONE_WARNING);

  // Bob removes his picture.
  await bob.run({ kind: "set-picture", picture: NO_PICTURE });

  // Alice sees the letter again.
  await alice.waitUntil("no picture of Bob", () => alice.readFirstBuddy().pictureName === "");

  // Bob signs off.
  await bob.run({ kind: "sign-off" });

  // Alice sees him leave.
  await alice.waitUntil("Bob is offline", () => alice.readPresence("Bob") === "offline");

  // Alice writes to nobody.
  await alice.write("Bob", "you missed this");

  // Incordex keeps the message.
  await alice.waitUntil("the offline message is kept", () => listTexts(alice.readMessages("Bob")).includes("you missed this") && areAllPermanent(alice.readMessages("Bob")));

  // Alice leaves too, so nobody could hand the message over.
  alice.desk.close();

  // Bob comes back.
  await bob.signOn(false);

  // Bob finds the message on Incordex.
  await bob.waitUntil("the offline message", () => listTexts(bob.readMessages("Alice")).includes("you missed this"));

  // Bob leaves again.
  bob.desk.close();

  // Nothing on Bob's computer can be read without the password.
  expect(readAllFiles(bob.directory)).not.toContain("you missed this");

  // Alice's computer is lost. She only has her words.
  const newAlice = new Person("Alice");

  // The server knows her.
  await newAlice.signOn(false);

  // The new computer has no key.
  expect(newAlice.readSnapshot().phase).toBe("choosing-key");

  // A typing error is noticed.
  await newAlice.run({ kind: "restore-key", recoveryWords: "abandon ability" });

  // She can try again.
  expect(newAlice.readSnapshot().phase).toBe("choosing-key");

  // She types the right words.
  await newAlice.run({ kind: "restore-key", recoveryWords: `  ${alice.readRecoveryWords().toUpperCase()} ` });

  // All messages of both sides come back in order.
  await newAlice.waitUntil("the old chat", () => listTexts(newAlice.readMessages("Bob")).join("|") === ["hey bob :-)", LONG_TEXT, "you missed this"].join("|"));

  // Her picture came back.
  await newAlice.waitUntil("the own picture", () => newAlice.readSnapshot().self.pictureName === alice.readSnapshot().self.pictureName);

  // The buddy list came back too.
  expect(newAlice.readFirstBuddy()).toMatchObject({ screenName: "Bob", groupName: "Buddies" });

  // Old messages do not ring the bell.
  expect(newAlice.hasHeardBell()).toBe(false);

  // Leave.
  newAlice.desk.close();
}, TEST_LIMIT_IN_MILLISECONDS);

// Photos and files lie on Incordex, and the message only carries their key.
test.skipIf(!hasIrcServer)("a photo and a large file arrive through Incordex, and nobody else can read them", async () => {

  // The sender.
  const sender = new Person("PhotoFan");

  // The receiver.
  const receiver = new Person("Admirer");

  // Both create a screen name.
  await Promise.all([sender.join(), receiver.join()]);

  // The sender needs coins.
  readElement(incordexWorlds, FIRST_POSITION).mineFor(sender.readSnapshot().archive.walletAddress);

  // Both know each other.
  await Promise.all([sender.run({ kind: "add-buddy", screenName: "Admirer", groupName: "Buddies" }), receiver.run({ kind: "add-buddy", screenName: "PhotoFan", groupName: "Buddies" })]);

  // The cabinet has to be there before the price is known.
  await sender.waitUntil("a cabinet", () => sender.readSnapshot().archive.state === "ready" && sender.readFirstBuddy().hasKey);

  // The window asks for the price.
  await sender.run({ kind: "price-file", byteLength: LARGE_FILE_BYTE_LENGTH });

  // It is known, and there are enough coins.
  await sender.waitUntil("the price", () => sender.events.some((event) => event.kind === "file-priced" && event.isAffordable && event.priceText !== ""));

  // Send a photo with words.
  await sender.run({ kind: "send-file", screenName: "Admirer", text: "look at this", style: PLAIN_STYLE, reference: "", fileName: "../cat.jpg", content: ALICE_PICTURE });

  // The words arrive at once.
  await receiver.waitUntil("the message", () => listTexts(receiver.readMessages("PhotoFan")).includes("look at this"));

  // Read the message.
  const { message } = readElement(receiver.readMessages("PhotoFan"), FIRST_POSITION);

  // The name is safe.
  expect(message).toMatchObject({ kind: "file" });

  // Nobody can choose a directory on another computer.
  expect(message.details).toContain('"name":"_cat.jpg"');

  // The photo follows with the next blocks.
  await receiver.waitForPhoto("PhotoFan", message.identifier);

  // Send a file with two parts.
  await sender.run({ kind: "send-file", screenName: "Admirer", text: "", style: PLAIN_STYLE, reference: "", fileName: "notes.bin", content: encodePicture(new Uint8Array(LARGE_FILE_BYTE_LENGTH).fill(LARGE_FILE_FILLING)) });

  // Both parts have to be in the cabinet.
  await sender.waitUntil("everything is saved", () => sender.readMessages("Admirer").length === TWO_MESSAGES && areAllPermanent(sender.readMessages("Admirer")));

  // Leave.
  sender.desk.close();

  // The receiver leaves too.
  receiver.desk.close();
}, TEST_LIMIT_IN_MILLISECONDS);

// A room has no owner and no server.
test.skipIf(!hasIrcServer)("three people talk in a chat room, and a new computer finds everything", async () => {

  // Two of the guests do not know each other.
  const host = new Person("Nora");

  // The first guest stays online.
  const firstGuest = new Person("Emil");

  // The second guest comes later.
  const secondGuest = new Person("Ida");

  // Everybody signs on.
  await Promise.all([host.join(), firstGuest.join(), secondGuest.join()]);

  // The host needs coins for the pages.
  await host.earnCoins();

  // So does a guest.
  await firstGuest.earnCoins();

  // The host knows both.
  await Promise.all([host.befriend("Emil"), host.befriend("Ida")]);

  // Open the room with one of them.
  await host.run({ kind: "open-room", title: "Book Club", screenNames: ["Emil"] });

  // The window opens.
  await host.waitUntil("the own room", () => host.readOpenedRoom() !== "");

  // All of them use the same name for the room.
  const roomName = host.readOpenedRoom();

  // The first guest comes in.
  await firstGuest.acceptInvitation("Nora");

  // Both have the same room.
  expect(firstGuest.readOpenedRoom()).toBe(roomName);

  // Both know the title.
  await firstGuest.waitUntil("the title", () => firstGuest.readSnapshot().buddies.some((view) => view.isRoom && view.nickname === "Book Club"));

  // Say something.
  await host.write(roomName, "Welcome!");

  // Everybody has a name in the room.
  await firstGuest.waitUntil("the first words", () => firstGuest.readRoomLines(roomName).includes("Nora: Welcome!"));

  // Answer.
  await firstGuest.write(roomName, "Thank you.");

  // The answer has a name too.
  await host.waitUntil("the answer", () => host.readRoomLines(roomName).includes("Emil: Thank you."));

  // Everything goes to Incordex.
  await host.waitUntil("saved words", () => areAllPermanent(host.readMessages(roomName)));

  // One more guest.
  await host.run({ kind: "invite", screenName: roomName, screenNames: ["Ida"] });

  // The second guest comes in.
  await secondGuest.acceptInvitation("Nora");

  // The past is there, also from somebody unknown.
  await secondGuest.waitUntil("the past", () => secondGuest.readRoomLines(roomName).join() === "Nora: Welcome!,Emil: Thank you.");

  // Strangers can talk to each other in the room.
  await secondGuest.write(roomName, "Hello Emil!");

  // The words arrive although this guest has no coins.
  await firstGuest.waitUntil("words from a stranger", () => firstGuest.readRoomLines(roomName).includes("Ida: Hello Emil!"));

  // Two people like the same line.
  await Promise.all([firstGuest.praiseFirstLine(roomName), secondGuest.praiseFirstLine(roomName)]);

  // The emoji stands there once.
  await host.waitUntil("both reactions", () => listReactingNames(host.readMessages(roomName)).toSorted().join() === "Emil,Ida");

  // The first guest leaves.
  await firstGuest.run({ kind: "leave-room", screenName: roomName });

  // The others see it.
  await secondGuest.waitUntil("somebody leaving", () => listGoneNames(secondGuest.readSnapshot().buddies).join() === "Emil");

  // Nobody can write after leaving.
  await firstGuest.write(roomName, "One more thing");

  // The line exists nowhere.
  expect(firstGuest.readRoomLines(roomName)).not.toContain(": One more thing");

  // The diary has to be on Incordex before the computer breaks.
  await host.waitUntil("everything saved", () => host.readSnapshot().archive.waitingMessageCount === FIRST_POSITION);

  // Read the words that bring everything back.
  const recoveryWords = host.readRecoveryWords();

  // Give the diary one more block.
  await Bun.sleep(DIARY_PAUSE_IN_MILLISECONDS);

  // The old computer is gone.
  await host.run({ kind: "sign-off" });

  // Buy a new one.
  const newComputer = new Person("Nora");

  // The name is known already.
  await newComputer.signOn(false);

  // Bring the key back.
  await newComputer.run({ kind: "restore-key", recoveryWords });

  // The room comes back with all its lines.
  await newComputer.waitUntil("the old room", () => newComputer.readSnapshot().buddies.some((view) => view.isRoom && view.nickname === "Book Club"));

  // Open it.
  await newComputer.run({ kind: "open-conversation", screenName: roomName });

  // Everything that was saved is there.
  await newComputer.waitUntil("the old lines", () => newComputer.readRoomLines(roomName).join().startsWith(": Welcome!,Emil: Thank you."));

  // Everybody goes home.
  await Promise.all([firstGuest.run({ kind: "sign-off" }), secondGuest.run({ kind: "sign-off" }), newComputer.run({ kind: "sign-off" })]);
}, TEST_LIMIT_IN_MILLISECONDS);

// A network can start over, and then nothing that was saved before exists any more.
test.skipIf(!hasIrcServer)("after the chain has started again, everything is saved once more", async () => {

  // Two people talk.
  const [paula, quinn] = [new Person("Paula"), new Person("Quinn")];

  // Both sign on.
  await Promise.all([paula.join(), quinn.join()]);

  // They know each other.
  await paula.befriend("Quinn");

  // The words cost something.
  await paula.earnCoins();

  // Write something.
  await paula.write("Quinn", "Still here?");

  // It is saved.
  await paula.waitUntil("a saved message", () => paula.readMessages("Quinn").length === ONE_MESSAGE && areAllPermanent(paula.readMessages("Quinn")));

  // Another network begins.
  const secondWorld = await startIncordexWorld();

  // Paula gets the coins there too.
  secondWorld.mineFor(paula.readSnapshot().archive.walletAddress);

  // Both ask the new node.
  await Promise.all([paula.moveTo(secondWorld), quinn.moveTo(secondWorld)]);

  // The message is not saved there yet.
  await paula.waitUntil("a message that waits again", () => !areAllPermanent(paula.readMessages("Quinn")));

  // It is saved without any help.
  await paula.waitUntil("a message that is saved again", () => areAllPermanent(paula.readMessages("Quinn")));

  // The other side finds it there, and only once.
  await quinn.waitUntil("a message from the new chain", () => quinn.readMessages("Paula").length === ONE_MESSAGE && areAllPermanent(quinn.readMessages("Paula")));

  // Both leave.
  await Promise.all([paula.desk.close(), quinn.desk.close()]);

  // The second network ends.
  secondWorld.close();
}, TEST_LIMIT_IN_MILLISECONDS);

// The own node keeps what buddies save, and answers the questions of the desk.
test.skipIf(!hasIrcServer)("the own node holds the data of buddies, and only while they are buddies", async () => {

  // Two people talk.
  const [rosa, simon] = [new Person("Rosa"), new Person("Simon")];

  // Both sign on.
  await Promise.all([rosa.join(), simon.join()]);

  // Nobody has a node without wanting one.
  expect(rosa.readSnapshot().node).toMatchObject({ state: "off", hasUnusedData: false });

  // Rosa wants one.
  await rosa.switchNode(true);

  // It runs in the background.
  await rosa.waitUntil("a node that works", () => rosa.readSnapshot().node.state === "ready");

  // They know each other.
  await rosa.befriend("Simon");

  // Simon pays for the own words.
  await simon.earnCoins();

  // Simon writes something.
  await simon.write("Rosa", "Please keep this.");

  // The node holds what Simon has saved.
  await rosa.waitUntil("the data of Simon", () => rosa.readHeldNames().includes("Simon"));

  // Rosa needs coins too.
  await rosa.earnCoins();

  // Rosa answers.
  await rosa.write("Simon", "I do.");

  // The postman works through the own node.
  await rosa.waitUntil("a saved answer", () => areAllPermanent(rosa.readMessages("Simon")) && rosa.readMessages("Simon").length === TWO_MESSAGES);

  // The own data is held too.
  await rosa.waitUntil("the own data", () => rosa.readHeldNames().join() === "Rosa,Simon");

  // They are no buddies any more.
  await rosa.run({ kind: "remove-buddy", screenName: "Simon" });

  // The own data stays.
  await rosa.waitUntil("a node without the data of Simon", () => rosa.readHeldNames().join() === "Rosa");

  // Rosa does not want the node any more.
  await rosa.switchNode(false);

  // The data can be deleted now.
  await rosa.waitUntil("the end of the node", () => rosa.readSnapshot().node.state === "off" && rosa.readSnapshot().node.hasUnusedData);

  // Delete it.
  await rosa.run({ kind: "delete-node-data" });

  // Nothing is left.
  await rosa.waitUntil("an empty place", () => !rosa.readSnapshot().node.hasUnusedData);

  // Both leave.
  await Promise.all([rosa.run({ kind: "sign-off" }), simon.run({ kind: "sign-off" })]);
}, TEST_LIMIT_IN_MILLISECONDS);

// The deposit is money, so every way in and out is tried.
test.skipIf(!hasIrcServer)("a deposit wins coins, and comes back completely", async () => {

  // One person is enough.
  const vera = new Person("Vera");

  // Vera signs on.
  await vera.join();

  // The deposit is paid out of the postage.
  await vera.earnCoins();

  // The node runs.
  await vera.switchNode(true);

  // Less than one coin is refused.
  await vera.run({ kind: "change-deposit", amountText: "0.5" });

  // Nothing has started.
  expect(vera.readSnapshot().node.rewards.ownerName).toBe("");

  // Wait for a cabinet and for enough coins.
  await vera.waitUntil("enough postage", () => vera.readSnapshot().archive.state === "ready" && Number(vera.readSnapshot().archive.balanceText) > ENOUGH_COINS);

  // Make a deposit.
  await vera.run({ kind: "change-deposit", amountText: SMALL_DEPOSIT });

  // It arrives in the chain.
  await vera.waitUntil("a deposit", () => vera.readRewards().isSettled && vera.readRewards().depositedText === SMALL_DEPOSIT);

  // It wins.
  await vera.waitUntil("a win", () => vera.readRewards().winCount > NO_WINS && Number(vera.readRewards().earnedText) > NO_WINS);

  // Held data takes no part, because nobody has agreed.
  expect(vera.readRewards()).toMatchObject({ isEarningWithHeldData: false, answeredPieceCount: 0 });

  // The saved buddy list is data that can be held.
  await vera.run({ kind: "add-buddy", screenName: "Nobody", groupName: "Buddies" });

  // Vera agrees that everybody can see held pieces.
  await vera.run({ kind: "change-held-data-earning", isWanted: true });

  // The list of pieces gets into a block.
  await vera.waitUntil("held data in the draws", () => vera.readRewards().isEarningWithHeldData && vera.readRewards().answeredPieceCount > NO_PIECES);

  // Make it larger.
  await vera.run({ kind: "change-deposit", amountText: LARGER_DEPOSIT });

  // Only the difference is paid.
  await vera.waitUntil("a larger deposit", () => vera.readRewards().isSettled && vera.readRewards().depositedText === LARGER_DEPOSIT);

  // Nobody gets anything from now on, so the balance can be compared.
  readElement(incordexWorlds, FIRST_POSITION).mineFor(encodeAddress(new Uint8Array(ADDRESS_BYTE_LENGTH)));

  // Remember the postage without the deposit.
  const oldBalance = Number(vera.readSnapshot().archive.balanceText);

  // Take everything back.
  await vera.run({ kind: "change-deposit", amountText: "0" });

  // The key is gone when the coins are back.
  await vera.waitUntil("the end of the deposit", () => vera.readRewards().ownerName === "");

  // Another look at the chain finds nothing in the wallet of the deposit.
  expect(vera.readRewards()).toMatchObject({ depositedText: "0", foundText: "", isEarningWithHeldData: false });

  // The deposit is postage again, except for the fees.
  await vera.waitUntil("the coins of the deposit", () => Number(vera.readSnapshot().archive.balanceText) > oldBalance + Number(LARGER_DEPOSIT) - HIGHEST_FEES);

  // No key lies around.
  expect(readdirSync(join(vera.directory, "node"))).not.toContain("deposit.key");

  // Leave.
  await vera.run({ kind: "sign-off" });

  // The node ends too.
  vera.desk.close();
}, TEST_LIMIT_IN_MILLISECONDS);
