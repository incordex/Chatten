/**
 * Tests that nothing but the person ends a visit to an IRC server.
 */

// The test runner, the troublemakers and the keeper.
import { expect, setSystemTime, test } from "bun:test";
import type { Problem } from "@chatten/foundation";
import { AttemptPlanner, ConnectionKeeper, type ConnectionRhythm, describeNetwork, type EndReason, STANDARD_RHYTHM, SurroundingsWatcher } from "@chatten/irc-client";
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
  elsewherePause: LONGER_QUICK_PAUSE,
  recoveryPause: QUICK_PAUSE,
  heartbeatPause: LONGER_QUICK_PAUSE,
  unsteadyAfter: QUICK_PAUSE,
  silentAfter: LONGER_QUICK_PAUSE,
  quickSilentAfter: QUICK_PAUSE,
  lostAfter: SECOND,
  patiencePerLine: NEVER,
  lookPause: QUICK_PAUSE,
  sleepAfter: SECOND,
};

/** A rhythm that does nothing by itself while a test runs. */
const PATIENT_RHYTHM: ConnectionRhythm = {
  ...QUICK_RHYTHM,
  brokenPauses: [LONG_TIME_IN_SECONDS * SECOND],
  elsewherePause: LONG_TIME_IN_SECONDS * SECOND,
  heartbeatPause: LONG_TIME_IN_SECONDS * SECOND,
  silentAfter: LONG_TIME_IN_SECONDS * SECOND,
  lostAfter: LONG_TIME_IN_SECONDS * SECOND,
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

/** How a visit goes. */
interface VisitPlan {

  /** Whether the name is new. */
  readonly isRegistration: boolean;

  /** Whether the person wants it now. */
  readonly isByHand: boolean;

  /** The durations. */
  readonly rhythm: ConnectionRhythm;

  /** Describes the network of the computer. */
  readonly lookAtNetwork: () => string;
}

/** The visit of most tests. */
const ORDINARY_VISIT: VisitPlan = { isRegistration: false, isByHand: true, rhythm: QUICK_RHYTHM, lookAtNetwork: describeNetwork };

/**
 * Starts a visit.
 *
 * @param port Where the server listens.
 * @param plan How the visit goes.
 * @returns The keeper and what it reports.
 */
function startVisit(port: number, plan = ORDINARY_VISIT): Visit {

  // Collect everything.
  const report: Report = { signOns: [], gaps: [], ends: [] };

  // Go to the server.
  const keeper = new ConnectionKeeper(
    { server: { host: LOCAL_HOST, port }, screenName: SCREEN_NAME, password: "kickflip", isRegistration: plan.isRegistration, canNameExist: false, isByHand: plan.isByHand, hasWorked: false },
    {
      handleSignedOn: (isFirstTime) => report.signOns.push(isFirstTime),
      handleGap: (problem) => report.gaps.push(problem),
      handleGivenUp: (problem) => report.ends.push(problem),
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

        // Nobody writes in these tests.
      },
      handlePresence: () => {

        // Nobody is watched in these tests.
      },
    },
    plan.rhythm,
    plan.lookAtNetwork,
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
    server.behavior.takenName = isTrouble ? SCREEN_NAME : "";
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
  const { keeper, report } = startVisit(server.port, { ...ORDINARY_VISIT, isRegistration: true });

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
  server.behavior.takenName = SCREEN_NAME;

  // Break the connection.
  server.hangUp();

  // The keeper notices it.
  await waitUntil(() => report.gaps.length > NEVER);

  // The person leaves.
  keeper.signOff();

  // The server is fine again.
  server.behavior.takenName = "";

  // Give a wrong keeper the time to come back.
  await Bun.sleep(SEVERAL_ATTEMPTS_IN_MILLISECONDS);

  // Even impatience changes nothing.
  keeper.connectNow(true);

  // Wait once more.
  await Bun.sleep(SEVERAL_ATTEMPTS_IN_MILLISECONDS);

  // Nobody is there.
  expect(keeper.isSignedOn).toBeFalse();

  // There was one visit.
  expect(report.signOns).toEqual([true]);

  // End the server.
  server.close();
});

/** One visit through a network that can break. */
interface NetworkVisit extends Visit {

  /** The server. */
  readonly server: StubbornServer;

  /** The network. */
  readonly network: BreakableNetwork;
}

/**
 * Signs on through a network that can break.
 *
 * @param plan How the visit goes.
 * @returns A promise of the visit.
 */
async function startNetworkVisit(plan = ORDINARY_VISIT): Promise<NetworkVisit> {

  // Start a good server.
  const server = await startStubbornServer();

  // Lay a cable to it.
  const network = await new BreakableNetwork(server.port).open();

  // Sign on.
  const visit = startVisit(network.port, plan);

  // The network is still good.
  await waitUntil(() => visit.keeper.isSignedOn);

  // Return everything.
  return { ...visit, server, network };
}

/**
 * Ends a visit and its network.
 *
 * @param visit The visit.
 * @returns Nothing.
 */
function endNetworkVisit(visit: NetworkVisit): void {

  // Leave.
  visit.keeper.signOff();

  // Take the network down.
  visit.network.close();

  // End the server.
  visit.server.close();
}

// A router that restarts forgets every connection, and tells nobody.
test("a second connection takes the place of a dead one without a gap", async () => {

  // Sign on.
  const visit = await startNetworkVisit();

  // Nothing arrives any more.
  visit.network.killSilently();

  // The heartbeat notices it.
  await waitUntil(() => visit.report.signOns.length === TWO_VISITS);

  // The old connection was never given up, so there was no gap.
  expect(visit.report.gaps).toEqual([]);

  // Lines go through again.
  visit.keeper.sendNotice("Annika", "Still here", "message");

  // The server gets it on the new connection.
  await waitUntil(() => visit.server.receivedLines.some((line) => line.includes("Still here")));

  // Leave.
  endNetworkVisit(visit);
});

// A slow network is no dead one.
test("a connection that answers late stays, and the second one leaves", async () => {

  // Sign on.
  const visit = await startNetworkVisit();

  // Everything stands still, also for new connections.
  visit.network.freeze();

  // The keeper opens a second connection.
  await waitUntil(() => visit.network.connectionCount === TWO_VISITS);

  // Everything arrives now, and the older answer comes first.
  visit.network.repair();

  // Give a wrong keeper the time for a change.
  await Bun.sleep(SEVERAL_ATTEMPTS_IN_MILLISECONDS);

  // The first connection is still the one that counts.
  expect(visit.report).toEqual({ signOns: [true], gaps: [], ends: [] });

  // No third one was needed.
  expect(visit.network.connectionCount).toBe(TWO_VISITS);

  // Leave.
  endNetworkVisit(visit);
});

// A computer that wakes up, or that changes from the cable to the radio, has a dead connection.
test("a new network is noticed at once", async () => {

  // The computer is at home.
  let networkName = "home";

  // The heartbeat alone would need far too long.
  const visit = await startNetworkVisit({ ...ORDINARY_VISIT, rhythm: PATIENT_RHYTHM, lookAtNetwork: () => networkName });

  // The old connection dies.
  visit.network.killSilently();

  // The computer is in a train now.
  networkName = "train";

  // The keeper has looked at the addresses.
  await waitUntil(() => visit.report.signOns.length === TWO_VISITS);

  // There was no gap.
  expect(visit.report.gaps).toEqual([]);

  // Leave.
  endNetworkVisit(visit);
});

// Nobody wants to wait for the next planned attempt when the network is back.
test("a new network ends the pause of a gap", async () => {

  // The computer is at home.
  let networkName = "home";

  // The next attempt is far away.
  const visit = await startNetworkVisit({ ...ORDINARY_VISIT, rhythm: PATIENT_RHYTHM, lookAtNetwork: () => networkName });

  // Somebody stumbles over the cable.
  visit.network.cut();

  // The gap begins.
  await waitUntil(() => !visit.keeper.isSignedOn);

  // The computer has found another network.
  networkName = "train";

  // The keeper tries again at once.
  await waitUntil(() => visit.keeper.isSignedOn);

  // This is the second sign-on.
  expect(visit.report.signOns).toEqual([true, false]);

  // Leave.
  endNetworkVisit(visit);
});

// The clock of the wall goes on while everything else stands still.
test("a computer that wakes up is noticed", async () => {

  // Collect the changes.
  const changes: string[] = [];

  // The network stays the same.
  const watcher = new SurroundingsWatcher(() => changes.push("awake"), QUICK_RHYTHM, () => "home");

  // Look a few times.
  await Bun.sleep(LONGER_QUICK_PAUSE + QUICK_PAUSE);

  // Nothing has happened.
  expect(changes).toEqual([]);

  // The computer has slept for more than an hour.
  setSystemTime(new Date(Date.now() + LONG_TIME_IN_SECONDS * SECOND));

  // Look a few times again.
  await Bun.sleep(LONGER_QUICK_PAUSE + QUICK_PAUSE);

  // The clock is right again.
  setSystemTime();

  // It was noticed once.
  expect(changes).toEqual(["awake"]);

  // Leave nothing running.
  watcher.stop();
});

/**
 * Signs on, and lets the connection end while the server keeps the name.
 *
 * @param change Changes the behavior of the server before the end.
 * @param plan How the visit goes.
 * @returns A promise of the visit, which is in a gap or over it already.
 */
async function loseName(change: (behavior: StubbornServer["behavior"]) => void, plan = ORDINARY_VISIT): Promise<NetworkVisit> {

  // Sign on.
  const visit = await startNetworkVisit(plan);

  // The server believes in the old connection.
  visit.server.behavior.takenName = SCREEN_NAME;

  // The test decides about the rest.
  change(visit.server.behavior);

  // Somebody stumbles over the cable.
  visit.network.cut();

  // The gap begins.
  await waitUntil(() => visit.report.gaps.length > NEVER);

  // Return it.
  return visit;
}

/**
 * Lists what a service was asked for.
 *
 * @param server The server.
 * @returns The lines.
 */
function listWishes(server: StubbornServer): readonly string[] {

  // Only services get private messages in these tests.
  return server.receivedLines.filter((line) => line.startsWith("PRIVMSG"));
}

// Each service for names has its own word.
test.each(["REGAIN", "RECOVER", "GHOST"])("the name comes back from an old connection with %s", async (takingWord) => {

  // The service knows one word.
  const visit = await loseName((behavior) => {

    // The others do nothing.
    behavior.takingWord = takingWord;
  });

  // The first attempt gets the name.
  await waitUntil(() => visit.keeper.isSignedOn);

  // There was one gap, and one new connection.
  expect([visit.report.gaps.length, visit.network.connectionCount]).toEqual([ONCE, TWO_VISITS]);

  // The service never sees the password.
  expect(listWishes(visit.server).join(" ")).not.toContain("kickflip");

  // Leave.
  endNetworkVisit(visit);
});

// Two computers would take the name from each other for ever.
test("an automatic attempt leaves a living computer alone, and a person wins", async () => {

  // The other computer answers.
  const visit = await loseName((behavior) => {

    // The service would do everything.
    behavior.takingWord = "REGAIN";

    // Somebody is there.
    behavior.isHolderAlive = true;
  }, { ...ORDINARY_VISIT, rhythm: { ...PATIENT_RHYTHM, brokenPauses: [NEVER] } });

  // The attempt ends with an explanation.
  await waitUntil(() => visit.report.gaps.length === TWO_VISITS);

  // The other computer still has the name.
  expect(visit.report.gaps).toContainEqual(expect.objectContaining({ text: "You are signed on at another computer." }));

  // The service was not asked for anything.
  expect(listWishes(visit.server)).toEqual([]);

  // The person sits at this computer.
  visit.keeper.connectNow(true);

  // Now the other one loses the name.
  await waitUntil(() => visit.keeper.isSignedOn);

  // Nobody was signed off.
  expect(visit.report.ends).toEqual([]);

  // Leave.
  endNetworkVisit(visit);
});

// The name of a stranger stays with the stranger.
test("a new name that somebody has already is refused at once", async () => {

  // Somebody uses the name.
  const server = await startStubbornServer();

  // The name has no owner yet, but a user.
  server.behavior.takenName = SCREEN_NAME;

  // Try to create it.
  const { report } = startVisit(server.port, { ...ORDINARY_VISIT, isRegistration: true });

  // The person has to choose another one.
  await waitUntil(() => report.ends.length > NEVER);

  // Nobody asked the service.
  expect(listWishes(server)).toEqual([]);

  // End the server.
  server.close();
});
