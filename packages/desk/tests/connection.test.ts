/**
 * Tests that a visit survives a broken network, with a real IRC server.
 *
 * The tests need the Ergo IRC server. Set ERGO_PATH to its program, otherwise they are skipped.
 */

// The test runner, the world and the desk.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Desk, STANDARD_DESK_RHYTHM } from "@chatten/desk";
import type { DeskEvent, DeskPhase, ResumeVisitCommand, ServerSettings } from "@chatten/desk-protocol";
import { PLAIN_STYLE } from "@chatten/messages";
import { BreakableNetwork, ERGO_PATH, type IrcWorld, LOCAL_HOST, startIrcWorld } from "@chatten/test-world";
import { ABSENT, findFirst, type Optional, readElement } from "@incordex/primitives";

/** Every test takes less time than this. */
const TEST_LIMIT_IN_MILLISECONDS = 90_000;

/** The pause between two looks at the state. */
const LOOK_PAUSE_IN_MILLISECONDS = 20;

/** The longest wait for one thing. Two people who meet for the first time exchange long keys, and the server reads them slowly. */
const WAITING_LIMIT_IN_MILLISECONDS = 30_000;

/** The only element of a list. */
const FIRST_POSITION = 0;

/** Nobody listens at this port. */
const DEAD_PORT = 1;

/** The pause between attempts in these tests. */
const QUICK_PAUSE_IN_MILLISECONDS = 100;

/** A new connection needs less time than this. */
const LONG_ENOUGH_IN_MILLISECONDS = 1_000;

/** The connection before a cut and the one after it. */
const TWO_CONNECTIONS = 2;

/** The last element is one step before the end. */
const LAST_COUNT = 1;

/** An away message. */
const AWAY_TEXT = "Lunch";

/** Whether the IRC server is installed. */
const hasIrcServer = ERGO_PATH !== "";

/** The running IRC server. The first element is the only one. */
const ircWorlds: IrcWorld[] = [];

/** One person behind a network that can break. */
interface Visitor {

  /** The desk. */
  readonly desk: Desk;

  /** The network. */
  readonly network: BreakableNetwork;

  /** Every phase of the visit, without repetitions. */
  readonly phases: DeskPhase[];

  /** Everything that the desk has said. */
  readonly events: DeskEvent[];

  /** The files of the person. */
  readonly directory: string;

  /** Everything that the desk wanted to be remembered for the time after a crash. */
  readonly memories: Optional<ResumeVisitCommand>[];
}

/**
 * Describes servers.
 *
 * @param ircPort The port of the IRC server.
 * @returns The settings. There is no Incordex node.
 */
function describeServers(ircPort: number): ServerSettings {

  // Everything runs on this computer.
  return { ircHost: LOCAL_HOST, ircPort, nodeHost: LOCAL_HOST, nodePort: DEAD_PORT };
}

/**
 * Opens a desk that tries again quickly.
 *
 * @param network The network.
 * @param directory The files of the person.
 * @returns The person, who has not done anything yet.
 */
function openDesk(network: BreakableNetwork, directory: string): Visitor {

  // Collect the phases.
  const phases: DeskPhase[] = [];

  // Collect the texts.
  const events: DeskEvent[] = [];

  // Collect the memories.
  const memories: Optional<ResumeVisitCommand>[] = [];

  // Notes a new phase.
  const noteEvent = (event: DeskEvent): void => {

    // Tests look for texts in it.
    events.push(event);

    // Other events and repetitions do not matter.
    if (event.kind === "snapshot" && event.snapshot.phase !== phases.at(-LAST_COUNT)) {

      // Keep the order.
      phases.push(event.snapshot.phase);
    }
  };

  // Shorten all durations.
  const rhythm = {
    ...STANDARD_DESK_RHYTHM,
    brokenPauses: [QUICK_PAUSE_IN_MILLISECONDS],
    limits: [],
    heartbeatPause: LONG_ENOUGH_IN_MILLISECONDS,
    silentAfter: LONG_ENOUGH_IN_MILLISECONDS,
    patiencePerLine: LONG_ENOUGH_IN_MILLISECONDS,
  };

  // Open the desk.
  const desk = new Desk(directory, noteEvent, rhythm, (memory) => memories.push(memory));

  // Return everything.
  return { desk, network, phases, events, directory, memories };
}

/**
 * Lets a new person sign on through a network that can break.
 *
 * @param screenName The new screen name.
 * @returns A promise of the person, whose key does not exist yet.
 */
async function welcomeVisitor(screenName: string): Promise<Visitor> {

  // Lay the cable to the server.
  const network = await new BreakableNetwork(readElement(ircWorlds, FIRST_POSITION).port).open();

  // Open a desk with new files.
  const visitor = openDesk(network, mkdtempSync(join(tmpdir(), "chatten-visitor-")));

  // Take what the next steps need.
  const { desk, phases } = visitor;

  // Tell where the servers are.
  await desk.executeCommand({ kind: "change-settings", settings: describeServers(network.port) });

  // Ask for the name.
  await desk.executeCommand({ kind: "sign-on", screenName, password: "correct-horse", isRegistration: true, isByHand: true });

  // The server confirms it.
  await waitForPhase(phases, "choosing-key");

  // Return the person.
  return visitor;
}

/**
 * Waits until a phase begins.
 *
 * @param phases The phases so far.
 * @param phase The phase.
 * @param deadline When to give up.
 * @returns A promise that resolves in this phase.
 */
async function waitForPhase(phases: readonly DeskPhase[], phase: DeskPhase, deadline = Date.now() + WAITING_LIMIT_IN_MILLISECONDS): Promise<void> {

  // Do not wait forever.
  if (Date.now() > deadline) {

    // The phases explain what went wrong.
    throw new Error(`Never ${phase}, but ${phases.join(", ")}.`);
  }

  // Look again after a pause.
  if (phases.at(-LAST_COUNT) !== phase) {

    // Give the others some time.
    await Bun.sleep(LOOK_PAUSE_IN_MILLISECONDS);

    // Look again.
    await waitForPhase(phases, phase, deadline);
  }
}

// One server is enough.
beforeAll(async () => {

  // Without the program, the tests are skipped.
  if (hasIrcServer) {

    // Start it.
    ircWorlds.push(await startIrcWorld());
  }
});

// Leave nothing running.
afterAll(() => {

  // Stop the server.
  ircWorlds.forEach((ircWorld) => ircWorld.close());
});

// The account stays open, and Setup can be changed meanwhile.
test.skipIf(!hasIrcServer)("a cut brings the person back to the same server", async () => {

  // Sign on.
  const { desk, network, phases } = await welcomeVisitor("Annika");

  // Make the key.
  await desk.executeCommand({ kind: "create-key" });

  // Everything works.
  await waitForPhase(phases, "online");

  // The person changes the server for the next time.
  await desk.executeCommand({ kind: "change-settings", settings: describeServers(DEAD_PORT) });

  // Somebody stumbles over the cable.
  network.cut();

  // The first attempt comes at once, and may be too quick for the windows to notice anything.
  await Bun.sleep(LONG_ENOUGH_IN_MILLISECONDS);

  // The visit goes on at the old server.
  await waitForPhase(phases, "online");

  // This is really a second connection.
  expect(network.connectionCount).toBe(TWO_CONNECTIONS);

  // Leave.
  desk.close();

  // Nobody was signed off in between.
  expect(phases).not.toContain("signed-off");

  // Take the network down.
  network.close();
}, TEST_LIMIT_IN_MILLISECONDS);

// Writing down twenty-four words takes longer than some networks last.
test.skipIf(!hasIrcServer)("a gap does not disturb somebody who chooses a key", async () => {

  // Sign on.
  const { desk, network, phases } = await welcomeVisitor("Bobby");

  // The network goes away.
  network.takeAway();

  // Several attempts fail.
  await Bun.sleep(QUICK_PAUSE_IN_MILLISECONDS + QUICK_PAUSE_IN_MILLISECONDS);

  // The person makes the key in the middle of the gap.
  await desk.executeCommand({ kind: "create-key" });

  // The account is open, although nobody is online.
  await waitForPhase(phases, "reconnecting");

  // The network comes back.
  network.repair();

  // The person is online.
  await waitForPhase(phases, "online");

  // Nothing had to be repeated.
  expect(phases).toEqual(["choosing-key", "signing-on", "reconnecting", "online"]);

  // Leave.
  desk.close();

  // Take the network down.
  network.close();
}, TEST_LIMIT_IN_MILLISECONDS);

/**
 * Checks whether an event shows a text in a chat.
 *
 * @param event The event.
 * @param text The text.
 * @returns True when one of the messages contains it.
 */
function hasText(event: DeskEvent, text: string): boolean {

  // The place inside of the message does not matter.
  return event.kind === "conversation" && JSON.stringify(event.messages).includes(text);
}

/**
 * Waits until a desk has a text in one of its chats.
 *
 * @param visitor The person.
 * @param text The text.
 * @param deadline When to give up.
 * @returns A promise that resolves when it is there.
 */
async function waitForMessage(visitor: Visitor, text: string, deadline = Date.now() + WAITING_LIMIT_IN_MILLISECONDS): Promise<void> {

  // Look into every event.
  const isThere = findFirst(visitor.events, (event) => hasText(event, text)).isPresent;

  // Do not wait forever.
  if (!isThere && Date.now() > deadline) {

    // Name the missing text.
    throw new Error(`Never got "${text}".`);
  }

  // Look again after a pause.
  if (!isThere) {

    // Give the others some time.
    await Bun.sleep(LOOK_PAUSE_IN_MILLISECONDS);

    // Look again.
    await waitForMessage(visitor, text, deadline);
  }
}

// The server believes for minutes that somebody with a dead connection is there, and takes every line.
test.skipIf(!hasIrcServer)("nothing gets lost in a connection that has died without a word", async () => {

  // Two people sign on.
  const [clara, dario] = await Promise.all([welcomeVisitor("Clara"), welcomeVisitor("Dario")]);

  // Both make a key.
  await Promise.all([clara.desk.executeCommand({ kind: "create-key" }), dario.desk.executeCommand({ kind: "create-key" })]);

  // They know each other.
  await clara.desk.executeCommand({ kind: "add-buddy", screenName: "Dario", groupName: "Buddies" });

  // Both directions count.
  await dario.desk.executeCommand({ kind: "add-buddy", screenName: "Clara", groupName: "Buddies" });

  // They talk.
  await clara.desk.executeCommand({ kind: "send-message", screenName: "Dario", text: "Before", style: PLAIN_STYLE, reference: "" });

  // Everything works.
  await waitForMessage(dario, "Before");

  // The router of Clara forgets the connection.
  clara.network.killSilently();

  // Clara notices nothing yet.
  await clara.desk.executeCommand({ kind: "send-message", screenName: "Dario", text: "From the dead line", style: PLAIN_STYLE, reference: "" });

  // Dario sees Clara online, and so does the server.
  await dario.desk.executeCommand({ kind: "send-message", screenName: "Clara", text: "Into the dead line", style: PLAIN_STYLE, reference: "" });

  // Both texts arrive over the second connection.
  await Promise.all([waitForMessage(dario, "From the dead line"), waitForMessage(clara, "Into the dead line")]);

  // Clara has never seen a gap.
  expect(clara.phases).not.toContain("reconnecting");

  // Both leave.
  clara.desk.close();

  // The other one too.
  dario.desk.close();

  // Take the networks down.
  clara.network.close();

  // The other one too.
  dario.network.close();
}, TEST_LIMIT_IN_MILLISECONDS);

/**
 * Reads what the desk wanted to be remembered last.
 *
 * @param visitor The person.
 * @returns The newest memory.
 */
function readLastMemory(visitor: Visitor): Optional<ResumeVisitCommand> {

  // Count from the end.
  return readElement(visitor.memories, visitor.memories.length - LAST_COUNT);
}

/**
 * Checks whether the windows have shown somebody online with the away message.
 *
 * @param visitor The person.
 * @returns True when they have.
 */
function isAwayOnline(visitor: Visitor): boolean {

  // Other events do not matter.
  return visitor.events.some((event) => event.kind === "snapshot" && event.snapshot.phase === "online" && event.snapshot.self.awayText === AWAY_TEXT);
}

// The windows stay open when the desk stops by accident, and the native side starts a new one.
test.skipIf(!hasIrcServer)("a new desk goes on with the visit after a crash", async () => {

  // Sign on.
  const visitor = await welcomeVisitor("Elif");

  // Make the key.
  await visitor.desk.executeCommand({ kind: "create-key" });

  // Everything works.
  await waitForPhase(visitor.phases, "online");

  // Go to lunch.
  await visitor.desk.executeCommand({ kind: "set-away", awayText: AWAY_TEXT });

  // Several changes together make one memory.
  await Bun.sleep(LONG_ENOUGH_IN_MILLISECONDS);

  // The last memory counts.
  const memory = readLastMemory(visitor);

  // The password has worked, so there is one.
  if (!memory.isPresent) {

    // Stop the test.
    throw new Error("The desk remembers nothing.");
  }

  // The new desk must not take the name from another computer or create it again.
  expect(memory.value).toMatchObject({ awayText: AWAY_TEXT, credentials: { isRegistration: false, isByHand: false } });

  // The desk is gone.
  await visitor.desk.executeCommand({ kind: "sign-off" });

  // Several changes together make one memory.
  await Bun.sleep(LONG_ENOUGH_IN_MILLISECONDS);

  // Whoever signs off is forgotten.
  expect(readLastMemory(visitor)).toEqual(ABSENT);

  // The next desk has the same files.
  const nextVisitor = openDesk(visitor.network, visitor.directory);

  // It hears about the visit first.
  await nextVisitor.desk.executeCommand(memory.value);

  // The person is back.
  await waitForPhase(nextVisitor.phases, "online");

  // Nobody had to choose a key or sign on again.
  expect(nextVisitor.phases).not.toContainAnyValues(["signed-off", "choosing-key"]);

  // Buddies still see the message.
  expect(isAwayOnline(nextVisitor)).toBeTrue();

  // Leave.
  nextVisitor.desk.close();

  // Take the network down.
  visitor.network.close();
}, TEST_LIMIT_IN_MILLISECONDS);
