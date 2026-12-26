/**
 * Tests that nothing but the person ends a visit to an IRC server.
 */

// The test runner, the troublemakers and the keeper.
import { expect, test } from "bun:test";
import type { Problem } from "@chatten/foundation";
import { AttemptPlanner, ConnectionKeeper, type ConnectionRhythm, type EndReason, STANDARD_RHYTHM } from "@chatten/irc-client";
import { BreakableNetwork, LOCAL_HOST, startStubbornServer, type StubbornServer } from "@chatten/test-world";

/** The person of these tests. */
const SCREEN_NAME = "MilaSk8r";

/** A chance in the middle, so that pauses are exactly as long as planned. */
const MIDDLE_CHANCE = 0.5;

/** One second in milliseconds. */
const SECOND = 1_000;

/** The pause between two looks at the state. */
const LOOK_PAUSE_IN_MILLISECONDS = 10;

/** The longest wait for one thing. */
const WAITING_LIMIT_IN_MILLISECONDS = 5_000;

/** Long enough for several attempts in the quick rhythm. */
const SEVERAL_ATTEMPTS_IN_MILLISECONDS = 400;

/** The number of visits in a test with one gap. */
const TWO_VISITS = 2;

/** One time. */
const ONCE = 1;

/** Never. */
const NEVER = 0;

/** How many connections break in a row. */
const MANY_FAILURES = 40;

/** When the first attempts happen, in seconds. The fourth one waits until the first one is a minute old. */
const EXPECTED_ATTEMPT_SECONDS = "0, 0, 10, 60, 120, 240, 360, ";

/** The time that is watched in the test of the limits. */
const TEN_MINUTES_IN_SECONDS = 600;

/** The second pause after a broken connection. */
const SECOND_PAUSE_IN_SECONDS = 10;

/** The pause while a server is out of reach. */
const UNREACHABLE_PAUSE_IN_SECONDS = 15;

/** The same pause after an hour. */
const LONG_UNREACHABLE_PAUSE_IN_SECONDS = 60;

/** A little later. */
const SHORT_TIME_IN_SECONDS = 30;

/** More than an hour. */
const LONG_TIME_IN_SECONDS = 3_700;

/** A pause of the quick rhythm. */
const QUICK_PAUSE = 50;

/** A longer pause of the quick rhythm. */
const LONGER_QUICK_PAUSE = 100;

/** The most connections that a server may see in that time. */
const FEW_CONNECTIONS = 10;

/** The quick rhythm of the tests. */
const QUICK_RHYTHM: ConnectionRhythm = {
  brokenPauses: [NEVER, QUICK_PAUSE, LONGER_QUICK_PAUSE],
  unreachablePause: QUICK_PAUSE,
  longUnreachablePause: QUICK_PAUSE,
  longAbsence: SECOND,
  busyPause: LONGER_QUICK_PAUSE,
  refusedPauses: [QUICK_PAUSE],
  steadyAfter: SECOND,
  chanceShare: NEVER,
  limits: [],
};

/** Everything that a keeper has reported. */
interface Report {

  /** The sign-ons. Each element tells whether it was the first one. */
  readonly signOns: boolean[];

  /** The problems of the gaps. */
  readonly gaps: Problem[];

  /** The problems that ended a visit. */
  readonly ends: Problem[];
}

/** One visit and what happened during it. */
interface Visit {

  /** Keeps the person there. */
  readonly keeper: ConnectionKeeper;

  /** Everything that it has reported. */
  readonly report: Report;
}

/**
 * Starts a visit.
 *
 * @param port Where the server listens.
 * @param isRegistration Whether the name is new.
 * @returns The keeper and what it reports.
 */
function startVisit(port: number, isRegistration = false): Visit {

  // Collect everything.
  const report: Report = { signOns: [], gaps: [], ends: [] };

  // Go to the server.
  const keeper = new ConnectionKeeper(
    { server: { host: LOCAL_HOST, port }, screenName: SCREEN_NAME, password: "kickflip", isRegistration, canNameExist: false },
    {
      handleSignedOn: (isFirstTime) => report.signOns.push(isFirstTime),
      handleGap: (problem) => report.gaps.push(problem),
      handleGivenUp: (problem) => report.ends.push(problem),
      handleNotice: () => {

        // Nobody writes in these tests.
      },
      handlePresence: () => {

        // Nobody is watched in these tests.
      },
    },
    QUICK_RHYTHM,
  );

  // Return both.
  return { keeper, report };
}

/**
 * Waits until something is true.
 *
 * @param isTrue Checks it.
 * @param deadline When to give up.
 * @returns A promise that resolves when it is true.
 */
async function waitUntil(isTrue: () => boolean, deadline = Date.now() + WAITING_LIMIT_IN_MILLISECONDS): Promise<void> {

  // Do not wait forever.
  if (Date.now() > deadline) {

    // The test fails here.
    throw new Error("This has never become true.");
  }

  // Look again after a pause.
  if (!isTrue()) {

    // Give the others some time.
    await Bun.sleep(LOOK_PAUSE_IN_MILLISECONDS);

    // Look again.
    await waitUntil(isTrue, deadline);
  }
}

/**
 * Signs on, makes trouble for a while, and looks whether the visit survives.
 *
 * @param makeTrouble Changes the behavior of the server. It gets false at the end of the trouble.
 * @returns A promise of what the keeper has reported.
 */
async function surviveTrouble(makeTrouble: (server: StubbornServer, isTrouble: boolean) => void): Promise<Report> {

  // Start with a good server.
  const server = await startStubbornServer();

  // Sign on.
  const { keeper, report } = startVisit(server.port);

  // The first time has to work.
  await waitUntil(() => keeper.isSignedOn);

  // The trouble begins.
  makeTrouble(server, true);

  // The connection breaks in the middle of it.
  server.hangUp();

  // Several attempts fail.
  await Bun.sleep(SEVERAL_ATTEMPTS_IN_MILLISECONDS);

  // Nobody can be on this server now.
  expect(keeper.isSignedOn).toBeFalse();

  // The trouble ends.
  makeTrouble(server, false);

  // The keeper has to come back alone.
  await waitUntil(() => keeper.isSignedOn);

  // Leave.
  keeper.signOff();

  // End the server.
  server.close();

  // Let the test look at it.
  return report;
}

/**
 * Plans the attempts of a connection that breaks at once each time.
 *
 * @param planner The planner.
 * @param reason Why each attempt fails.
 * @param startTime When the first one starts.
 * @returns The times of all attempts in milliseconds.
 */
function planFailures(planner: AttemptPlanner, reason: EndReason, startTime: number): readonly number[] {

  // Each attempt starts after the pause of the one before.
  return Array.from({ length: MANY_FAILURES }).reduce<readonly number[]>((times) => {

    // The last planned attempt happens now.
    const now = times.at(-ONCE) ?? startTime;

    // The server sees it.
    planner.noteReached(now);

    // It fails, and the next one is planned.
    return [...times, now + planner.planAfter(reason, now)];
  }, [startTime]);
}

/**
 * Turns times into seconds.
 *
 * @param times The times in milliseconds.
 * @returns The times in seconds.
 */
function convertToSeconds(times: readonly number[]): readonly number[] {

  // Seconds are easier to read.
  return times.map((time) => time / SECOND);
}

/**
 * Counts what happens before a moment.
 *
 * @param times The times.
 * @param moment The moment.
 * @returns The number of earlier times.
 */
function countTimesBefore(times: readonly number[], moment: number): number {

  // Compare each time.
  return times.filter((time) => time < moment).length;
}

/**
 * Counts how often somebody asked a server to check a password.
 *
 * @param server The server.
 * @returns The number.
 */
function countPasswordChecks(server: StubbornServer): number {

  // Each check starts with this line.
  return server.receivedLines.filter((line) => line === "AUTHENTICATE PLAIN").length;
}

// Servers count connections, and shut out whoever has too many.
test("the pauses grow, and never break the limits of a server", () => {

  // Leave out chance.
  const times = planFailures(new AttemptPlanner(STANDARD_RHYTHM, () => MIDDLE_CHANCE), "broken", NEVER);

  // The first attempt comes at once, and the later ones after more and more time.
  expect(convertToSeconds(times).join(", ")).toStartWith(EXPECTED_ATTEMPT_SECONDS);

  // This is far below the limit of every known server.
  expect(countTimesBefore(convertToSeconds(times), TEN_MINUTES_IN_SECONDS)).toBeLessThanOrEqual(FEW_CONNECTIONS);
});

// A good connection makes everything good again.
test("a steady connection starts the pauses from the beginning", () => {

  // Leave out chance.
  const planner = new AttemptPlanner(STANDARD_RHYTHM, () => MIDDLE_CHANCE);

  // Two connections break.
  expect([planner.planAfter("broken", NEVER), planner.planAfter("broken", NEVER)]).toEqual([NEVER, SECOND_PAUSE_IN_SECONDS * SECOND]);

  // The third one holds.
  planner.noteSteady();

  // The next problem is a new one.
  expect(planner.planAfter("broken", NEVER)).toBe(NEVER);
});

// The router is still starting, or the server is away for the night.
test("a server that is out of reach is tried often at first, and less often after an hour", () => {

  // Leave out chance.
  const planner = new AttemptPlanner(STANDARD_RHYTHM, () => MIDDLE_CHANCE);

  // It has just gone.
  expect(planner.planAfter("unreachable", NEVER)).toBe(UNREACHABLE_PAUSE_IN_SECONDS * SECOND);

  // It is still away a bit later.
  expect(planner.planAfter("unreachable", SHORT_TIME_IN_SECONDS * SECOND)).toBe(UNREACHABLE_PAUSE_IN_SECONDS * SECOND);

  // It has been away for more than an hour.
  expect(planner.planAfter("unreachable", LONG_TIME_IN_SECONDS * SECOND)).toBe(LONG_UNREACHABLE_PAUSE_IN_SECONDS * SECOND);
});

// This was the worst fault: other servers than Ergo keep the old connection for a while.
test("a nickname that is still taken does not sign anybody off", async () => {

  // The old connection still has the name.
  const report = await surviveTrouble((server, isTrouble) => {

    // Give it back later.
    server.behavior.isNameTaken = isTrouble;
  });

  // There were two visits to the server, and no end.
  expect(report).toMatchObject({ signOns: [true, false], ends: [] });
});

// Services restart, and refuse everybody meanwhile.
test("a refused password does not sign off somebody whose password has worked", async () => {

  // The service refuses everybody.
  const report = await surviveTrouble((server, isTrouble) => {

    // Accept them later.
    server.behavior.isPasswordRefused = isTrouble;
  });

  // There were two visits to the server, and no end.
  expect(report).toMatchObject({ signOns: [true, false], ends: [] });
});

// Some servers hide the ability while the services are away.
test("a missing service does not sign anybody off", async () => {

  // The service is away.
  const report = await surviveTrouble((server, isTrouble) => {

    // It comes back later.
    server.behavior.isServiceMissing = isTrouble;
  });

  // There were two visits to the server, and no end.
  expect(report).toMatchObject({ signOns: [true, false], ends: [] });
});

// A server that is full says so.
test("a server that wants fewer connections is asked again later", async () => {

  // It hangs up on everybody.
  const report = await surviveTrouble((server, isTrouble) => {

    // It is friendly again later.
    server.behavior.farewellText = isTrouble ? "Trying to reconnect too fast" : "";
  });

  // There were two visits to the server, and no end.
  expect(report.signOns).toHaveLength(TWO_VISITS);

  // Nobody gave up.
  expect(report.ends).toEqual([]);
});

// A typing mistake must not be repeated again and again.
test("a wrong password at the first sign-on ends the visit after one attempt", async () => {

  // Refuse everybody from the start.
  const server = await startStubbornServer();

  // The password is wrong.
  server.behavior.isPasswordRefused = true;

  // Try to sign on.
  const { report } = startVisit(server.port);

  // The person hears about it.
  await waitUntil(() => report.ends.length > NEVER);

  // Give a wrong keeper the time for more.
  await Bun.sleep(SEVERAL_ATTEMPTS_IN_MILLISECONDS);

  // There was one attempt.
  expect(countPasswordChecks(server)).toBe(ONCE);

  // It is explained in plain words.
  expect(report).toMatchObject({ signOns: [], gaps: [], ends: [{ text: "The screen name or the password is wrong." }] });

  // End the server.
  server.close();
});

// The computer starts before the network does.
test("the first sign-on waits for the network", async () => {

  // The server is fine.
  const server = await startStubbornServer();

  // The network is not.
  const network = await new BreakableNetwork(server.port).open();

  // Take it away.
  network.takeAway();

  // Try to sign on.
  const { keeper, report } = startVisit(network.port);

  // The person hears why it takes so long.
  await waitUntil(() => report.gaps.length > ONCE);

  // The network comes.
  network.repair();

  // Everything goes on alone.
  await waitUntil(() => keeper.isSignedOn);

  // This was the first time.
  expect(report).toMatchObject({ signOns: [true], ends: [] });

  // Leave.
  keeper.signOff();

  // Take the network down.
  network.close();

  // End the server.
  server.close();
});

// The name exists, but nobody has told the person.
test("a lost answer to a registration ends in a normal sign-on", async () => {

  // The server creates the name and hangs up.
  const server = await startStubbornServer();

  // This happens only once.
  server.behavior.isRegistrationLost = true;

  // Ask for a new name.
  const { keeper, report } = startVisit(server.port, true);

  // The next attempt hears that the name exists, and uses the password.
  await waitUntil(() => keeper.isSignedOn);

  // Nobody gave up.
  expect(report).toMatchObject({ signOns: [true], ends: [] });

  // There is one account.
  expect(Array.from(server.accountNames)).toEqual([SCREEN_NAME]);

  // Leave.
  keeper.signOff();

  // End the server.
  server.close();
});

// The other side of staying is leaving.
test("nothing comes back after signing off, also in the middle of a gap", async () => {

  // Start with a good server.
  const server = await startStubbornServer();

  // Sign on.
  const { keeper, report } = startVisit(server.port);

  // The first time has to work.
  await waitUntil(() => keeper.isSignedOn);

  // Start a gap.
  server.behavior.isNameTaken = true;

  // Break the connection.
  server.hangUp();

  // The keeper notices it.
  await waitUntil(() => report.gaps.length > NEVER);

  // The person leaves.
  keeper.signOff();

  // The server is fine again.
  server.behavior.isNameTaken = false;

  // Give a wrong keeper the time to come back.
  await Bun.sleep(SEVERAL_ATTEMPTS_IN_MILLISECONDS);

  // Even impatience changes nothing.
  keeper.connectNow();

  // Wait once more.
  await Bun.sleep(SEVERAL_ATTEMPTS_IN_MILLISECONDS);

  // Nobody is there.
  expect(keeper.isSignedOn).toBeFalse();

  // There was one visit.
  expect(report.signOns).toEqual([true]);

  // End the server.
  server.close();
});
