/**
 * Tests that the deposit gets exactly the coins that it needs, also when things happen at the same moment.
 */

// The test runner, and the keeper.
import { expect, test } from "bun:test";
import { NO_COINS } from "@chatten/archive";
import type { DepositReport } from "@chatten/node-keeper";
import { createPresent } from "@incordex/primitives";
import { DepositKeeper, type DepositKeeperOptions } from "../source/deposit-keeper.ts";

/** One coin in units. */
const ONE_COIN = 1_000_000_000n;

/** What the wallet has on top for fees. */
const FEE_RESERVE = 10_000_000n;

/** Wins that are worth collecting. */
const LARGE_WINS = 100_000_000n;

/** The length of a key. */
const KEY_BYTE_LENGTH = 32;

/** Every byte of the key. */
const KEY_BYTE = 7;

/** The newest block. */
const BLOCK_HEIGHT = 50;

/** Two coins are deposited, and everything is as it should be. */
const CALM_DEPOSIT: DepositReport = { blockHeight: BLOCK_HEIGHT, wantedAmount: ONE_COIN + ONE_COIN, depositedAmount: ONE_COIN + ONE_COIN, freeAmount: LARGE_WINS, isSettled: true, hasProblem: false };

/** An empty list. */
const NOTHING = 0;

/**
 * Stands in for everything that does not matter in a test.
 *
 * @returns Nothing.
 */
function ignoreChange(): void {

  // The tests look only at the coins.
}

/** A keeper, and what it has done. */
interface Scene {

  /** The keeper. */
  readonly keeper: DepositKeeper;

  /** What was paid into the wallet of the deposit. */
  readonly paidAmounts: bigint[];

  /** What stayed in the wallet each time wins were collected. */
  readonly keptAmounts: bigint[];
}

/**
 * Creates a keeper without a chain.
 *
 * @param deposit What the node tells.
 * @param changes The parts that are different in a test.
 * @returns The keeper, and what it does.
 */
function openScene(deposit: DepositReport, changes: Partial<DepositKeeperOptions> = {}): Scene {

  // Nothing has happened yet.
  const paidAmounts: bigint[] = [];

  // Nothing was collected either.
  const keptAmounts: bigint[] = [];

  // Every part answers at once.
  const keeper = new DepositKeeper({
    ownerName: "Vera",
    secretKey: new Uint8Array(KEY_BYTE_LENGTH).fill(KEY_BYTE),
    client: {
      readPurse: async () => ({ freeAmount: deposit.freeAmount, depositedAmount: deposit.depositedAmount }),
      collectCoins: async (_secretKey, keptAmount) => keptAmounts.push(keptAmount) > NOTHING,
    },
    postman: {
      readView: () => ({ state: "ready", blockHeight: BLOCK_HEIGHT, balance: ONE_COIN, postedIdentifiers: new Set<string>() }),
      sumGifts: () => NO_COINS,
      sendGift: (gift) => paidAmounts.push(gift.amount) > NOTHING,
    },
    nodeKeeper: { readDepositOwner: () => "Vera", readDeposit: () => createPresent(deposit), changeDeposit: ignoreChange, changeHeldDataEarning: ignoreChange, forgetDeposit: ignoreChange },
    handleNotice: ignoreChange,
    handleChange: ignoreChange,
    ...changes,
  });

  // The test looks at both lists.
  return { keeper, paidAmounts, keptAmounts };
}

// Wins are collected only from a calm deposit.
test("wins are collected when the deposit is as it should be", async () => {

  // Everything is calm.
  const scene = openScene(CALM_DEPOSIT);

  // Look.
  await scene.keeper.look();

  // The reserve stays.
  expect([scene.keptAmounts, scene.paidAmounts]).toEqual([[FEE_RESERVE], []]);
});

// Otherwise the coins for the larger deposit would go back as wins.
test("nothing is collected while the node still has an older wish", async () => {

  // The person has just asked for more.
  const scene = openScene({ ...CALM_DEPOSIT, isSettled: false });

  // Look.
  await scene.keeper.look();

  // Nothing moves.
  expect([scene.keptAmounts, scene.paidAmounts]).toEqual([[], []]);
});

// The collected wins are still counted by the chain, but they are on their way out.
test("a larger deposit does not count wins that are just leaving", async () => {

  // Everything is calm.
  const scene = openScene(CALM_DEPOSIT);

  // The wins leave, and the person asks for one coin more.
  await Promise.all([scene.keeper.look(), scene.keeper.changeDeposit("3")]);

  // The whole coin is paid, and nothing less.
  expect(scene.paidAmounts).toEqual([ONE_COIN]);
});

// Coins can get lost on the way, for example when a payment is dropped.
test("missing coins are sent again when the node cannot go on", async () => {

  // The node wants to deposit more than it has.
  const scene = openScene({ ...CALM_DEPOSIT, wantedAmount: ONE_COIN + ONE_COIN + ONE_COIN, isSettled: false, hasProblem: true });

  // Look twice at the same block.
  await scene.keeper.look();

  // The second look must not pay again.
  await scene.keeper.look();

  // Only the difference is paid, and only once.
  expect(scene.paidAmounts).toEqual([ONE_COIN + FEE_RESERVE - LARGE_WINS]);
});
