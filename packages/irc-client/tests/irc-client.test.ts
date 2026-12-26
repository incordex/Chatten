/**
 * Tests the text format of IRC and the rules for screen names.
 */

// The test runner and the client.
import { expect, test } from "bun:test";
import { NO_PROBLEM } from "@chatten/foundation";
import { formatIrcLine, isScreenName, parseIrcLine, testIrcServer } from "@chatten/irc-client";

/** Servers of the tests run only on this computer. */
const LOCAL_HOST = "127.0.0.1";

/** The system chooses a free port. */
const ANY_PORT = 0;

/** A server of a test. */
interface SmallServer {

  /** Where it listens. */
  readonly port: number;

  /** Ends it. */
  readonly stop: () => void;
}

/** Names that everybody can have. */
const GOOD_NAMES: readonly string[] = ["Alice", "xXDragonXx", "sk8r_boi-99"];

/** The count when every name is refused. */
const NO_NAMES = 0;

/**
 * Counts the names that Chatten accepts.
 *
 * @param names The names.
 * @returns The number of accepted names.
 */
function countScreenNames(names: readonly string[]): number {

  // Check each name.
  return names.filter(isScreenName).length;
}

// The facts in front of a line decide who is trusted.
test("a line is taken apart into tags, sender, command and parameters", () => {

  // This is what a notice from a signed-on buddy looks like.
  const line = parseIrcLine("@account=MilaSk8r;time=2026-12-25T22:43:00Z :MilaSk8r!~u@host NOTICE Alice :hello there: friend");

  // The server vouches for the account.
  expect(line.tags).toEqual(new Map([["account", "MilaSk8r"], ["time", "2026-12-25T22:43:00Z"]]));

  // The nickname ends at the exclamation mark.
  expect(line.sender).toBe("MilaSk8r");

  // The command has no spaces.
  expect(line.command).toBe("NOTICE");

  // The last parameter keeps its spaces and colons.
  expect(line.parameters).toEqual(["Alice", "hello there: friend"]);
});

// A line break is the only dangerous character of IRC.
test("a text cannot smuggle a second command into a line", () => {

  // Somebody could paste a text with a line break.
  expect(formatIrcLine("NOTICE", ["MilaSk8r"], "hi\r\nQUIT")).toMatch(/^NOTICE MilaSk8r :hi +QUIT$/u);
});

// The names are also used for files and windows.
test("screen names follow the old rules", () => {

  // These names are fine.
  expect(countScreenNames(GOOD_NAMES)).toBe(GOOD_NAMES.length);

  // The third name has a Kelvin sign, which looks like a K. The last one is too long.
  expect(countScreenNames(["", "9lives", "\u212Aitten", "two words", "a", "a2345678901234567"])).toBe(NO_NAMES);
});

/**
 * Starts a small server that answers every question with one line.
 *
 * @param answer The line.
 * @returns The server.
 */
function startSmallServer(answer: string): SmallServer {

  // Let the system choose the port.
  return Bun.listen({
    hostname: LOCAL_HOST,
    port: ANY_PORT,
    socket: {
      data: (socket) => {

        // The question does not matter.
        socket.write(`${answer}\r\n`);
      },
    },
  });
}

/**
 * Tests a server with a certain answer.
 *
 * @param answer The answer.
 * @returns A promise of the result.
 */
async function testAnswer(answer: string): ReturnType<typeof testIrcServer> {

  // Start it.
  const server = startSmallServer(answer);

  // Test it.
  const problem = await testIrcServer({ host: LOCAL_HOST, port: server.port });

  // Stop it.
  server.stop();

  // Return the result.
  return problem;
}

// People should learn about wrong servers before they choose a name.
test("the connection test recognizes good, unfitting and missing servers", async () => {

  // This one has everything.
  expect(await testAnswer(":small CAP * LS :sasl=PLAIN account-tag")).toEqual(NO_PROBLEM);

  // This one cannot say who writes.
  expect(await testAnswer(":small CAP * LS :sasl=PLAIN")).toMatchObject({ help: "servers" });

  // Start a server and stop it again, so that nobody listens at its port.
  const server = startSmallServer("");

  // Nobody answers there now.
  server.stop();

  // Trying again can help.
  expect(await testIrcServer({ host: LOCAL_HOST, port: server.port })).toMatchObject({ help: "retry", values: { host: LOCAL_HOST } });
});
