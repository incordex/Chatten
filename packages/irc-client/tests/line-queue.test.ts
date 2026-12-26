/**
 * Tests that lines wait for each other, and that everybody is watched on every server.
 */

// The test runner and the client.
import { expect, test } from "bun:test";
import { ConnectionKeeper, LineQueue, PresenceWatcher } from "@chatten/irc-client";
import { LOCAL_HOST, startStubbornServer, type StubbornServer } from "@chatten/test-world";
import { readElement } from "@incordex/primitives";

/** The question that a queue asks. */
const QUESTION = "PING chatten";

/** The number of lines that leave at once. */
const FIRST_LINES = 5;

/** More than a server takes at once. */
const MANY_LINES = 60;

/** A slow server needs this long for a line. */
const READING_PAUSE_IN_MILLISECONDS = 3;

/** The pause between two looks. */
const LOOK_PAUSE_IN_MILLISECONDS = 20;

/** The number of people. */
const MANY_PEOPLE = 150;

/** The names on the list of a common server. */
const LIST_LENGTH = 100;

/** One question asks for so many people. */
const NAMES_PER_QUESTION = 15;

/** One time. */
const ONCE = 1;

/** Never. */
const NEVER = 0;

/** The length of a line that is nearly as long as a line can be. */
const LONG_LINE_LENGTH = 500;

/** So many long lines leave at once. */
const FIRST_LONG_LINES = 4;

/**
 * Creates numbered lines or names.
 *
 * @param word The word in front of the number.
 * @param count How many.
 * @returns The lines.
 */
function createNumbered(word: string, count: number): readonly string[] {

  // Start with zero.
  return Array.from({ length: count }, (_element, position) => `${word}${position}`);
}

/**
 * Creates a queue that writes into a list.
 *
 * @param lines Collects what leaves.
 * @returns The queue.
 */
function createQueue(lines: string[]): LineQueue {

  // The answers come from the test.
  return new LineQueue(
    (lineText) => lines.push(lineText),
    () => {

      // Nobody watches the time here.
    },
  );
}

/**
 * Puts lines into a queue.
 *
 * @param queue The queue.
 * @param lines The lines.
 * @returns Nothing.
 */
function sendMessages(queue: LineQueue, lines: readonly string[]): void {

  // All of them are messages.
  lines.forEach((line) => queue.send(line, "message"));
}

/**
 * Reads the newest element.
 *
 * @param elements The elements.
 * @returns The last one.
 */
function readLast(elements: readonly string[]): string {

  // Count from the end.
  return readElement(elements, elements.length - ONCE);
}

/**
 * Writes many notices at once.
 *
 * @param keeper Who writes them.
 * @param texts The texts.
 * @returns Nothing.
 */
function writeNotices(keeper: ConnectionKeeper, texts: readonly string[]): void {

  // Nobody waits in between.
  texts.forEach((text) => keeper.sendNotice("Annika", text, "message"));
}

/**
 * Takes the lines out of what a server has received.
 *
 * @param server The server.
 * @returns The texts of all notices, in the order in which they arrived.
 */
function readNotices(server: StubbornServer): readonly string[] {

  // The text stands behind the receiver.
  return server.receivedLines.flatMap((line) => (line.startsWith("NOTICE Annika :") ? [line.slice("NOTICE Annika :".length)] : []));
}

/**
 * Waits until something is true. The limit of the test ends the wait.
 *
 * @param isTrue Checks it.
 * @returns A promise that resolves when it is true.
 */
async function waitUntil(isTrue: () => boolean): Promise<void> {

  // Look again after a pause.
  if (!isTrue()) {

    // Give the others some time.
    await Bun.sleep(LOOK_PAUSE_IN_MILLISECONDS);

    // Look again.
    await waitUntil(isTrue);
  }
}

// This keeps every server calm, without knowing its limits.
test("five lines leave, and the next ones wait for the answer of the server", () => {

  // Collect what leaves.
  const lines: string[] = [];

  // Write seven messages.
  const queue = createQueue(lines);

  // They are written at once.
  sendMessages(queue, createNumbered("line", FIRST_LINES + ONCE + ONCE));

  // The question goes out before the limit, so that the answer comes early.
  expect(lines).toEqual(["line0", "line1", "line2", QUESTION, "line3", "line4"]);

  // The server has read the first three.
  queue.noteAnswer();

  // Now there is room for the rest, and another question.
  expect(lines.slice(FIRST_LINES + ONCE)).toEqual(["line5", "line6", QUESTION]);
});

// Some servers count bytes and not lines.
test("long lines wait earlier", () => {

  // Collect what leaves.
  const lines: string[] = [];

  // Write long messages.
  sendMessages(createQueue(lines), createNumbered("x".repeat(LONG_LINE_LENGTH), MANY_LINES));

  // One of the lines is the question.
  expect(lines).toHaveLength(FIRST_LONG_LINES + ONCE);
});

// Nobody wants to wait for the picture of somebody else.
test("a message overtakes a picture, and a typing sign never waits", () => {

  // Collect what leaves.
  const lines: string[] = [];

  // Start with a picture.
  const queue = createQueue(lines);

  // Its first line leaves alone.
  queue.send("picture1", "picture");

  // The second one waits.
  queue.send("picture2", "picture");

  // This one is worthless later, and something waits already.
  queue.send("typing", "fleeting");

  // Somebody writes.
  queue.send("message", "message");

  // The message did not wait.
  expect(lines).toEqual(["picture1", QUESTION, "message"]);

  // The server has read the first line, but perhaps not the message.
  queue.noteAnswer();

  // The picture waits for a quiet moment.
  expect(readLast(lines)).toBe(QUESTION);

  // Now it has read everything.
  queue.noteAnswer();

  // The picture goes on.
  expect(readLast(lines)).toBe("picture2");
});

// This is what threw people out of InspIRCd again and again.
test("many messages at once reach a slow server without an end of the connection", async () => {

  // Common servers hang up when more than twenty lines wait.
  const server = await startStubbornServer();

  // Count the gaps.
  const gaps: string[] = [];

  // Sign on.
  const keeper = new ConnectionKeeper(
    { server: { host: LOCAL_HOST, port: server.port }, screenName: "MilaSk8r", password: "kickflip", isRegistration: false, canNameExist: false, isByHand: true, hasWorked: false },
    {
      handleSignedOn: () => {

        // The test looks at the keeper itself.
      },
      handleGap: (problem) => gaps.push(problem.text),
      handleGivenUp: (problem) => gaps.push(problem.text),
      handlePlan: () => {

        // Nobody counts down here.
      },
      handleAttempt: () => {

        // Nobody looks at the attempts.
      },
      handleSteadiness: () => {

        // Nobody looks at the state.
      },
      handlePersistence: () => {

        // These servers do not know it.
      },
      handleNotice: () => {

        // Nobody answers.
      },
      handlePresence: () => {

        // Nobody is watched.
      },
    },
  );

  // Signing on is quick.
  await waitUntil(() => keeper.isSignedOn);

  // The server gets slow.
  server.behavior.readingPause = READING_PAUSE_IN_MILLISECONDS;

  // Write everything at once.
  writeNotices(keeper, createNumbered("message ", MANY_LINES));

  // Everything arrives.
  await waitUntil(() => readNotices(server).length === MANY_LINES);

  // The order is right.
  expect(readNotices(server)).toEqual(createNumbered("message ", MANY_LINES));

  // The connection has never ended.
  expect(gaps).toEqual([]);

  // Leave.
  keeper.signOff();

  // End the server.
  server.close();
});

// Popular people have more buddies than a server watches.
test("names beyond the list of the server are asked for", () => {

  // Collect the questions.
  const questions: string[] = [];

  // Collect the answers.
  const reports: string[] = [];

  // Most servers watch a hundred names.
  const watcher = new PresenceWatcher((lineText) => questions.push(lineText), (screenName, isOnline) => reports.push(`${screenName} ${isOnline ? "online" : "offline"}`));

  // The server says so.
  watcher.readFeatures(["Mila", "MODES=20", `MONITOR=${LIST_LENGTH}`, "are supported"]);

  // Watch everybody.
  watcher.watch(createNumbered("Buddy", MANY_PEOPLE));

  // The first ones are on the list.
  expect(readElement(questions, NEVER)).toStartWith("MONITOR + buddy0,buddy1,");

  // The first one beyond it starts a question.
  expect(questions).toContain(`ISON ${createNumbered("buddy", LIST_LENGTH + NAMES_PER_QUESTION).slice(LIST_LENGTH).join(" ")}`);

  // The server knows two of them.
  watcher.processAnswer("Buddy100 Buddy114");

  // Everybody else of this question is offline, and nobody else is reported.
  expect(reports).toHaveLength(NAMES_PER_QUESTION);

  // Both are online.
  expect(reports).toContain("buddy100 online");

  // The other one stands at the end of the question.
  expect(readLast(reports)).toBe("buddy114 online");

  // Their neighbours are not.
  expect(reports).toContain("buddy101 offline");
});

// A server can have a smaller list than it says.
test("names that the server refuses are asked for", () => {

  // Collect the questions.
  const questions: string[] = [];

  // Nobody is reported here.
  const watcher = new PresenceWatcher((lineText) => questions.push(lineText), () => {

    // Only the questions matter.
  });

  // The server claims to have room.
  watcher.readFeatures(["MONITOR"]);

  // Watch three people.
  watcher.watch(["Annika", "Bobby", "Clara"]);

  // It has room for one.
  watcher.processFullList("Bobby,Clara");

  // The others are asked for.
  expect(questions).toEqual(["MONITOR + annika,bobby,clara", "ISON bobby clara"]);

  // One more comes later.
  watcher.watch(["Dario"]);

  // The list is still full.
  expect(readLast(questions)).toBe("ISON dario");
});
