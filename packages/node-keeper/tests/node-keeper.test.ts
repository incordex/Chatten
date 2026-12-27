/**
 * Tests that the node starts, starts again after an accident, and ends together with the desk.
 */

// The test runner, the files and the keeper.
import { expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { STANDARD_NODE_SETTINGS } from "@chatten/account-store";
import { NodeKeeper } from "@chatten/node-keeper";
import { createPresent } from "@incordex/primitives";
import { encodeAddress } from "@incordex/wallet";

/** Stands in for the Lite Client. */
const FALSE_NODE = fileURLToPath(new URL("./false-node.ts", import.meta.url));

/** The pause after the first accident. */
const SHORT_PAUSE = 20;

/** The pause after every other one. */
const LONGER_PAUSE = 40;

/** Everything goes faster than in the finished program. */
const QUICK_RHYTHM = { lookPause: 50, restartPauses: [SHORT_PAUSE, LONGER_PAUSE], healthyAfter: 60_000, patience: 5_000 };

/** The pause between two looks at the diary. */
const LOOK_PAUSE_IN_MILLISECONDS = 20;

/** The longest wait for one thing. */
const WAITING_LIMIT_IN_MILLISECONDS = 10_000;

/** Every test takes less time than this. */
const TEST_LIMIT_IN_MILLISECONDS = 30_000;

/** The false node fails with this name of a full node. */
const FAILING_HOST = "broken";

/** The first port. */
const FIRST_PORT = 1;

/** The length of a key. */
const KEY_BYTE_LENGTH = 32;

/** Every byte of the key in the test. */
const KEY_BYTE = 7;

/** The same byte as digits. */
const KEY_BYTE_TEXT = "07";

/** Three coins in units. */
const THREE_COINS = 3_000_000_000n;

/** What other people may do with a file. */
const RIGHTS_OF_OTHERS = 0o077;

/** Nothing at all. */
const NO_RIGHTS = 0;

/** Fills the first hash. */
const FIRST_FILLING = 1;

/** Fills the second hash. */
const SECOND_FILLING = 2;

/** Fills the third hash. */
const THIRD_FILLING = 3;

/** The length of a hash in an address. */
const HASH_BYTE_LENGTH = 32;

/** Three people with different hashes. */
const [FIRST_ADDRESS, SECOND_ADDRESS, THIRD_ADDRESS] = [encodeAddress(new Uint8Array(HASH_BYTE_LENGTH).fill(FIRST_FILLING)), encodeAddress(new Uint8Array(HASH_BYTE_LENGTH).fill(SECOND_FILLING)), encodeAddress(new Uint8Array(HASH_BYTE_LENGTH).fill(THIRD_FILLING))];

/** An address in a form that Incordex does not use any more. */
const EARLIER_ADDRESS = "incordex1jj6z44sz08zgrmdu9k7tp3q94hf6trxgysn7sl8vdkgkqavhghlqqvarkq";

/** Several starts in a row. */
const SEVERAL_STARTS = "start\nstart\nstart\n";

/** A keeper and its files. */
interface Place {

  /** The keeper. */
  readonly keeper: NodeKeeper;

  /** The directory of Chatten. */
  readonly dataDirectory: string;

  /** Reads what the false node has written. */
  readonly readDiary: () => string;
}

/**
 * Creates a keeper for a false node.
 *
 * @param dataDirectory The directory of Chatten.
 * @returns The keeper and its files.
 */
function openPlace(dataDirectory: string = mkdtempSync(join(tmpdir(), "chatten-node-"))): Place {

  // The false node writes there.
  const diaryPath = join(dataDirectory, "diary.txt");

  // Nobody listens in these tests.
  const keeper = new NodeKeeper(dataDirectory, createPresent([process.execPath, FALSE_NODE, diaryPath]), () => diaryPath, QUICK_RHYTHM);

  // Before the first start, there is no diary.
  return { keeper, dataDirectory, readDiary: () => (existsSync(diaryPath) ? readFileSync(diaryPath, "utf8") : "") };
}

/**
 * Waits until something is true.
 *
 * @param condition The condition.
 * @param startTime When the waiting started.
 * @returns A promise that resolves when the condition holds.
 */
async function waitUntil(condition: () => boolean, startTime: number = Date.now()): Promise<void> {

  // Do not wait forever.
  if (Date.now() - startTime > WAITING_LIMIT_IN_MILLISECONDS) {

    // The place in the test tells what was missing.
    throw new Error("The test waited too long.");
  }

  // Look again after a pause.
  if (!condition()) {

    // Give the process some time.
    await Bun.sleep(LOOK_PAUSE_IN_MILLISECONDS);

    // Look again.
    return waitUntil(condition, startTime);
  }
}

// The key is money, so nobody else may read it, and nothing may delete it by accident.
test("the key of a deposit is private, survives a restart, and goes at the end", async () => {

  // Nothing runs yet.
  const firstPlace = openPlace();

  // Switch it on.
  firstPlace.keeper.changeSettings({ ...STANDARD_NODE_SETTINGS, isSwitchedOn: true });

  // Make a deposit.
  firstPlace.keeper.changeDeposit("SunnyKat", new Uint8Array(KEY_BYTE_LENGTH).fill(KEY_BYTE), THREE_COINS);

  // The key lies here.
  const keyPath = join(firstPlace.dataDirectory, "node", "deposit.key");

  // The Lite Client reads digits.
  expect(readFileSync(keyPath, "utf8")).toBe(KEY_BYTE_TEXT.repeat(KEY_BYTE_LENGTH));

  // Windows has no such rights.
  expect(statSync(keyPath).mode & RIGHTS_OF_OTHERS).toBe(NO_RIGHTS);

  // Before the first answer, the wish is known.
  expect(firstPlace.keeper.readView("").rewards).toMatchObject({ ownerName: "SunnyKat", wantedText: "3", depositedText: "0", isSettled: false });

  // Nobody has agreed to show held data.
  expect(firstPlace.keeper.readView("").rewards.isEarningWithHeldData).toBe(false);

  // Now somebody does.
  firstPlace.keeper.changeHeldDataEarning(true);

  // The Lite Client reads one word.
  expect([readFileSync(join(firstPlace.dataDirectory, "node", "earn-with-choices.txt"), "utf8"), firstPlace.keeper.readView("").rewards.isEarningWithHeldData]).toEqual(["on\n", true]);

  // Switch it off.
  firstPlace.keeper.changeSettings(STANDARD_NODE_SETTINGS);

  // The program ends.
  firstPlace.keeper.close();

  // The program starts again.
  const secondPlace = openPlace(firstPlace.dataDirectory);

  // The data belongs to a deposit, so it cannot be deleted.
  secondPlace.keeper.deleteData();

  // Everything is still there.
  expect([existsSync(keyPath), secondPlace.keeper.readView("").hasUnusedData, secondPlace.keeper.readDepositOwner()]).toEqual([true, false, "SunnyKat"]);

  // The deposit is back.
  secondPlace.keeper.forgetDeposit();

  // The next owner has to agree again.
  expect(secondPlace.keeper.readView("").rewards.isEarningWithHeldData).toBe(false);

  // The key is gone, and the rest can be deleted.
  expect([existsSync(keyPath), secondPlace.keeper.readView("").hasUnusedData, secondPlace.keeper.readDepositOwner()]).toEqual([false, true, ""]);

  // End.
  secondPlace.keeper.close();
}, TEST_LIMIT_IN_MILLISECONDS);

// The person decides, and the choice survives the end of the program.
test("the node runs when it is wanted, also after the next start of the program", async () => {

  // Nothing is wanted yet.
  const firstPlace = openPlace();

  // Nothing runs.
  expect(firstPlace.keeper.readView("")).toMatchObject({ state: "off", hasUnusedData: false });

  // Switch it on.
  firstPlace.keeper.changeSettings({ ...STANDARD_NODE_SETTINGS, isSwitchedOn: true });

  // It starts.
  await waitUntil(() => firstPlace.readDiary() === "start\n");

  // The program ends, and the node ends with it.
  firstPlace.keeper.close();

  // Wait for the end.
  await waitUntil(() => firstPlace.readDiary() === "start\nend\n");

  // The program starts again.
  const secondPlace = openPlace(firstPlace.dataDirectory);

  // The node starts without a click.
  await waitUntil(() => secondPlace.readDiary() === "start\nend\nstart\n");

  // Another choice needs a new start.
  secondPlace.keeper.changeSettings({ ...STANDARD_NODE_SETTINGS, isSwitchedOn: true, isSharing: true });

  // The old process makes room first.
  await waitUntil(() => secondPlace.readDiary() === "start\nend\nstart\nend\nstart\n");

  // Switch it off.
  secondPlace.keeper.changeSettings(STANDARD_NODE_SETTINGS);

  // The data stays until somebody deletes it.
  await waitUntil(() => secondPlace.keeper.readView("").hasUnusedData);

  // Delete it.
  secondPlace.keeper.deleteData();

  // Nothing is left.
  expect(secondPlace.keeper.readView("")).toMatchObject({ state: "off", hasUnusedData: false });

  // End.
  secondPlace.keeper.close();
}, TEST_LIMIT_IN_MILLISECONDS);

// A node that fails must not need a click.
test("after an accident, the node starts again and says what was wrong", async () => {

  // The false node always fails.
  const { keeper, readDiary } = openPlace();

  // Switch it on.
  keeper.changeSettings({ ...STANDARD_NODE_SETTINGS, isSwitchedOn: true, lightHost: FAILING_HOST, lightPort: FIRST_PORT });

  // It tries again and again.
  await waitUntil(() => readDiary().startsWith(SEVERAL_STARTS));

  // The last line of the error explains it.
  await waitUntil(() => keeper.readView("").state === "stopped");

  // The window can show it.
  expect(keeper.readView("").problemText).toBe("The disk is full.");

  // A better address solves it at once.
  keeper.changeSettings({ ...STANDARD_NODE_SETTINGS, isSwitchedOn: true });

  // The old problem is gone.
  await waitUntil(() => keeper.readView("").state === "starting" && keeper.readView("").problemText === "");

  // End.
  keeper.close();
}, TEST_LIMIT_IN_MILLISECONDS);

// The Lite Client refuses blocks of another chain, and would never start again.
test("blocks of an earlier chain are removed, and the deposit key stays", async () => {

  // Somebody has used an older version.
  const { keeper, dataDirectory, readDiary } = openPlace();

  // The node keeps everything in one folder.
  const folderPath = join(dataDirectory, "node");

  // The old version had a folder.
  mkdirSync(folderPath);

  // It held blocks of another chain.
  writeFileSync(join(folderPath, "headers"), "old");

  // It also held the key of a deposit.
  writeFileSync(join(folderPath, "deposit.key"), "key");

  // The new version starts the node.
  keeper.changeSettings({ ...STANDARD_NODE_SETTINGS, isSwitchedOn: true });

  // Wait for the start.
  await waitUntil(() => readDiary() === "start\n");

  // Only the blocks are gone.
  expect([existsSync(join(folderPath, "headers")), readFileSync(join(folderPath, "deposit.key"), "utf8")]).toEqual([false, "key"]);

  // The node learns the new chain.
  writeFileSync(join(folderPath, "headers"), "new");

  // Another choice starts it again.
  keeper.changeSettings({ ...STANDARD_NODE_SETTINGS, isSwitchedOn: true, isSharing: true });

  // Wait for the second start.
  await waitUntil(() => readDiary() === "start\nend\nstart\n");

  // Blocks of the present chain stay.
  expect(readFileSync(join(folderPath, "headers"), "utf8")).toBe("new");

  // End.
  keeper.close();
}, TEST_LIMIT_IN_MILLISECONDS);

// Two accounts of the same computer can have different buddies.
test("the node holds the people of all accounts", () => {

  // Nothing runs in this test.
  const { keeper, dataDirectory } = openPlace();

  // One account has two people.
  keeper.changePeople("mila", [{ screenName: "Mila", isOwn: true, walletAddress: FIRST_ADDRESS }, { screenName: "Ben", isOwn: false, walletAddress: SECOND_ADDRESS }]);

  // Another account shares one of them.
  keeper.changePeople("ben", [{ screenName: "Ben", isOwn: true, walletAddress: SECOND_ADDRESS }, { screenName: "Emil", isOwn: false, walletAddress: THIRD_ADDRESS }]);

  // A third one has not signed on since the form of the addresses has changed.
  keeper.changePeople("nora", [{ screenName: "Nora", isOwn: true, walletAddress: EARLIER_ADDRESS }]);

  // Ben is here again.
  keeper.changePeople("ben", [{ screenName: "Ben", isOwn: true, walletAddress: SECOND_ADDRESS }, { screenName: "Emil", isOwn: false, walletAddress: THIRD_ADDRESS }]);

  // Switching on writes the choices.
  keeper.changeSettings({ ...STANDARD_NODE_SETTINGS, isSwitchedOn: true });

  // Everybody stands there once, and the old address is left out, because it would stop the node.
  expect(readFileSync(join(dataDirectory, "node", "choices.txt"), "utf8")).toBe(`author ${FIRST_ADDRESS}\nauthor ${SECOND_ADDRESS}\nauthor ${THIRD_ADDRESS}\n`);

  // The window only shows the people of the open account.
  expect(keeper.readView("").people).toMatchObject([{ screenName: "Ben", isOwn: true }, { screenName: "Emil", isOwn: false }]);

  // End.
  keeper.close();
});
