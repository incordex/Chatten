/**
 * Tests that short gaps make no noise, and that the windows get the truth about the connection.
 */

// The test runner and the parts.
import { expect, test } from "bun:test";
import type { ConnectionGapView } from "@chatten/desk-protocol";
import { createProblem } from "@chatten/foundation";
import { ConnectionLog } from "../source/connection-log.ts";
import { DoorKeeper } from "../source/door-keeper.ts";

/** How long somebody who has vanished is still shown in these tests. */
const DOOR_PAUSE_IN_MILLISECONDS = 40;

/** Long enough for every door. */
const LONG_ENOUGH_IN_MILLISECONDS = 80;

/** Short enough to be back in time. */
const SHORT_TIME_IN_MILLISECONDS = 10;

/** When the visit of the log starts. */
const START = 1_000;

/** The length of a gap. */
const GAP_LENGTH = 500;

/** More gaps than the log keeps. */
const MANY_GAPS = 25;

/** The gaps that the log keeps. */
const KEPT_GAPS = 20;

/** A problem of the network. */
const NETWORK_PROBLEM = createProblem("The connection was lost.");

/** The door keeper and what it says. */
interface House {

  /** The door keeper. */
  readonly doorKeeper: DoorKeeper;

  /** Every door in order. */
  readonly doors: string[];
}

/**
 * Opens a house with one guest.
 *
 * @returns The house. The first door is in the list already.
 */
function openHouse(): House {

  // Collect the doors.
  const doors: string[] = [];

  // Write down each one.
  const doorKeeper = new DoorKeeper(DOOR_PAUSE_IN_MILLISECONDS, (accountName, isOpen, isQuiet) => doors.push(`${accountName} ${isOpen ? "comes" : "goes"}${isQuiet ? " quietly" : ""}`));

  // Somebody is there.
  doorKeeper.welcome("mila");

  // Return both.
  return { doorKeeper, doors };
}

/**
 * Lets a connection end and come back.
 *
 * @param log The log.
 * @param position The number of the gap.
 * @returns Nothing.
 */
function repeatGap(log: ConnectionLog, position: number): void {

  // Each gap starts after the one before.
  const startedAt = START + position * (GAP_LENGTH + GAP_LENGTH);

  // The connection ends.
  log.noteGap(NETWORK_PROBLEM, "broken", startedAt);

  // It comes back.
  log.noteConnected(startedAt + GAP_LENGTH);
}

/**
 * Repeats gaps.
 *
 * @param log The log.
 * @returns The gaps that the log shows.
 */
function repeatManyGaps(log: ConnectionLog): readonly ConnectionGapView[] {

  // One after the other.
  Array.from({ length: MANY_GAPS }, (_element, position) => repeatGap(log, position));

  // Read the result.
  return log.readView().gaps;
}

// Two doors for a gap of a second were the most annoying part.
test("somebody who is back in time makes no noise", async () => {

  // Somebody is there.
  const { doorKeeper, doors } = openHouse();

  // The connection of the guest breaks.
  doorKeeper.letGo("mila");

  // The guest is quick.
  await Bun.sleep(SHORT_TIME_IN_MILLISECONDS);

  // The list still shows the guest.
  expect(doorKeeper.isShown("mila")).toBeTrue();

  // The guest is back.
  doorKeeper.welcome("mila");

  // Wait longer than any door.
  await Bun.sleep(LONG_ENOUGH_IN_MILLISECONDS);

  // Only the first door was heard.
  expect(doors).toEqual(["mila comes"]);

  // Now the guest leaves for good.
  doorKeeper.letGo("mila");

  // Wait for the door.
  await Bun.sleep(LONG_ENOUGH_IN_MILLISECONDS);

  // It closes, and everybody hears it.
  expect(doors).toEqual(["mila comes", "mila goes"]);
});

// After an own gap, everybody comes and goes at once.
test("the own gap makes no noise", async () => {

  // Two people are there.
  const { doorKeeper, doors } = openHouse();

  // The second one.
  doorKeeper.welcome("tofu");

  // The own connection breaks.
  doorKeeper.freeze();

  // It takes a while.
  await Bun.sleep(LONG_ENOUGH_IN_MILLISECONDS);

  // The list keeps its last state.
  expect([doorKeeper.isShown("mila"), doorKeeper.isShown("tofu")]).toEqual([true, true]);

  // The own connection is back.
  doorKeeper.settle();

  // One of them is still there.
  doorKeeper.welcome("mila");

  // Somebody has come meanwhile.
  doorKeeper.welcome("nova");

  // Wait for the end of the doubts.
  await Bun.sleep(LONG_ENOUGH_IN_MILLISECONDS);

  // The list is right.
  expect([doorKeeper.isShown("mila"), doorKeeper.isShown("tofu"), doorKeeper.isShown("nova")]).toEqual([true, false, true]);

  // Nobody has heard anything of it.
  expect(doors).toEqual(["mila comes", "tofu comes", "nova comes quietly", "tofu goes quietly"]);
});

// Setup shows this.
test("the log counts gaps and not attempts", () => {

  // The person signs on.
  const log = new ConnectionLog();

  // An attempt before the first sign-on is no gap.
  log.noteGap(NETWORK_PROBLEM, "unreachable", START);

  // The server is there.
  log.noteConnected(START);

  // The connection ends.
  log.noteGap(NETWORK_PROBLEM, "broken", START);

  // The next attempt is planned.
  log.notePlan(START + GAP_LENGTH);

  // The windows can count down.
  expect(log.readView()).toMatchObject({ state: "waiting", nextAttemptAt: START + GAP_LENGTH, gapCount: 1 });

  // It fails too.
  log.noteAttempt();

  // This is still the same gap.
  log.noteGap(NETWORK_PROBLEM, "elsewhere", START);

  // Now it works.
  log.noteConnected(START + GAP_LENGTH);

  // There was one gap.
  expect(log.readView()).toEqual({ state: "steady", isPersistent: false, nextAttemptAt: 0, connectedAt: START + GAP_LENGTH, gapCount: 1, gapMilliseconds: GAP_LENGTH, gaps: [{ startedAt: START, endedAt: START + GAP_LENGTH, problem: NETWORK_PROBLEM }] });

  // A second connection that takes over is no gap.
  log.noteSteadiness(false);

  // It takes over.
  log.noteConnected(START + GAP_LENGTH + GAP_LENGTH);

  // Nothing has changed.
  expect(log.readView()).toMatchObject({ state: "steady", connectedAt: START + GAP_LENGTH, gapCount: 1 });
});

// A bad night must not fill the memory.
test("the log keeps the newest gaps", () => {

  // The person signs on.
  const log = new ConnectionLog();

  // The server is there.
  log.noteConnected(START);

  // The list is short.
  expect(repeatManyGaps(log)).toHaveLength(KEPT_GAPS);

  // The number is not.
  expect(log.readView()).toMatchObject({ gapCount: MANY_GAPS, gapMilliseconds: MANY_GAPS * GAP_LENGTH });
});
