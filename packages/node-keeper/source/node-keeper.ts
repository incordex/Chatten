/**
 * Keeps the own node running for as long as Chatten runs.
 */

// The files, the process and the state of the Lite Client.
import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { readDepositOwner, readNodePeople, readNodeSettings, replaceFile, writeDepositOwner, writeNodePeople, writeNodeSettings } from "@chatten/account-store";
import { formatCoins, NO_COINS } from "@chatten/archive";
import type { HeldPersonView, NodeSettings, NodeState, NodeView, RewardView } from "@chatten/desk-protocol";
import { type LiteChoiceStatus, type LiteReport, readLiteStatus } from "@incordex/lite-application";
import { ABSENT, convertBytesToHexadecimal, createPresent, findFirst, type Optional, readElement } from "@incordex/primitives";
import { type NetworkAddress, parseNetworkAddress } from "@incordex/transport";
import { type NodeRhythm, STANDARD_NODE_RHYTHM } from "./node-rhythm.ts";
import { preparePresentChain } from "./chain-folder.ts";
import { createChoiceLines, createChoiceText, createNodeWords, nameChoiceFile, nameDepositFile, nameHeaderFile, nameHeldDataFile, nameKeyFile } from "./node-words.ts";

/** The folder of the Lite Client inside of the directory of Chatten. */
const NODE_FOLDER = "node";

/** Only this account of the computer can look into the folder, because the choices tell whom somebody knows. */
const PRIVATE_FOLDER = { recursive: true, mode: 0o700 };

/** Deletes a whole folder, also one that does not exist. */
const WHOLE_FOLDER = { recursive: true, force: true };

/** Nothing. */
const NONE = 0;

/** One more. */
const ONE = 1;

/** No words. */
const NO_TEXT = "";

/** Somebody whose data is held. */
export interface NodePerson {

  /** The screen name. */
  readonly screenName: string;

  /** Whether this is the person at this computer. */
  readonly isOwn: boolean;

  /** The address with which the person pays for pages. */
  readonly walletAddress: string;
}

/** The deposit of the own node, in units. */
export interface DepositReport {

  /** The newest block that the node knows. */
  readonly blockHeight: number;

  /** The wanted deposit. */
  readonly wantedAmount: bigint;

  /** What is deposited right now. */
  readonly depositedAmount: bigint;

  /** The other coins of the same wallet. */
  readonly freeAmount: bigint;

  /** Whether the deposit is as large as the person wants it. An older wish that the node still has does not count. */
  readonly isSettled: boolean;

  /** Whether the node cannot fulfil the wish by itself. */
  readonly hasProblem: boolean;
}

/** Held data takes part in the draws. The Lite Client knows this word. */
const HELD_DATA_EARNS = "on\n";

/** Held data does not take part. */
const HELD_DATA_RESTS = "off\n";

/** Rewards have many digits behind the point, and nobody needs the last ones. */
const SHOWN_UNIT = 10_000n;

/** The words that start this program as a node, the path of the program first. They are absent where that is not possible. */
export type NodeProgram = Optional<readonly string[]>;

/** The second process. The desk can end its input and read its errors. */
type NodeProcess = ChildProcessWithoutNullStreams;

/**
 * Finds the last line of a text.
 *
 * @param text The text.
 * @returns The line without spaces around it.
 */
function readLastLine(text: string): string {

  // The explanation of an error stands at the end.
  return text.trim().split("\n").slice(-ONE).join(NO_TEXT).trim();
}

/**
 * Finds the block up to which all choices were searched.
 *
 * @param report The state of the Lite Client.
 * @returns The lowest height of all choices.
 */
function findSearchedHeight(report: LiteReport): number {

  // Without a choice, there is nothing to search.
  return Math.min(report.blockHeight, ...report.choices.map((choice) => Math.max(choice.searchedHeight, NONE)));
}

/**
 * Writes an amount for people.
 *
 * @param amountText The amount in units, as the Lite Client tells it.
 * @returns The amount in coins with few digits.
 */
function describeAmount(amountText: string): string {

  // Leave out the smallest digits.
  return formatCoins(BigInt(amountText) - (BigInt(amountText) % SHOWN_UNIT));
}

/**
 * Tells whether a deposit is as large as the person wants it.
 *
 * @param earning What the Lite Client tells about the deposit.
 * @param wantedText The wish of the person in coins.
 * @returns True when the deposit, the wish that the Lite Client knows, and the newest wish are the same.
 */
function isSettledAt(earning: LiteReport["earning"][number], wantedText: string): boolean {

  // A moment after a change, the Lite Client still tells about the old wish.
  return earning.wantedDepositText === earning.depositedText && formatCoins(BigInt(earning.wantedDepositText)) === wantedText;
}

/**
 * Reads the deposit out of the state of the Lite Client.
 *
 * @param report The state.
 * @param wantedText The wish of the person in coins.
 * @returns The amounts, or an absent value when the Lite Client has no key.
 */
function readFirstDeposit(report: LiteReport, wantedText: string): Optional<DepositReport> {

  // The list has at most one element.
  return report.earning.reduce<Optional<DepositReport>>(
    (_deposit, earning) =>
      createPresent({
        blockHeight: report.blockHeight,
        wantedAmount: BigInt(earning.wantedDepositText),
        depositedAmount: BigInt(earning.depositedText),
        freeAmount: BigInt(earning.freeIcdText) + BigInt(earning.freeIcdxText),
        isSettled: isSettledAt(earning, wantedText),
        hasProblem: earning.problem !== NO_TEXT,
      }),
    ABSENT,
  );
}

/**
 * Adds what the Lite Client tells about the deposit.
 *
 * @param report The state of the Lite Client.
 * @param emptyView What is known without it.
 * @returns The deposit for the windows.
 */
function describeEarnings(report: LiteReport, emptyView: RewardView): RewardView {

  // The list has at most one element.
  return report.earning.reduce(
    (_view, earning) => ({
      ...emptyView,
      depositedText: formatCoins(BigInt(earning.depositedText)),
      isSettled: isSettledAt(earning, emptyView.wantedText),
      earnedText: describeAmount(earning.earnedText),
      dailyText: describeAmount(earning.expectedDailyText),
      winCount: earning.paidClaimCount,
      keptBlockCount: earning.keptChunkCount,
      neededBlockCount: earning.neededChunkCount,
      answeredPieceCount: earning.answeredPieceCount,
      problemText: earning.problem,
    }),
    emptyView,
  );
}

/** Starts, watches and stops the Lite Client. */
export class NodeKeeper {

  /** The directory of Chatten. */
  private readonly dataDirectory: string;

  /** The folder of the Lite Client. */
  private readonly folderPath: string;

  /** Starts this program as a node. */
  private readonly nodeProgram: NodeProgram;

  /** Hears that something has changed. */
  private readonly handleChange: () => void;

  /** All durations. */
  private readonly rhythm: NodeRhythm;

  /** The choices of the person. */
  private settings: NodeSettings;

  /** The people of the open account. */
  private people: readonly NodePerson[] = [];

  /** To whom the deposit belongs, or an empty text. */
  private depositOwner: string;

  /** The running process. */
  private child: Optional<NodeProcess> = ABSENT;

  /** What the Lite Client has told most recently. */
  private report: Optional<LiteReport> = ABSENT;

  /** Why the last process has ended. */
  private lastProblem = NO_TEXT;

  /** How many processes in a row have ended soon. */
  private accidentCount = NONE;

  /** Whether the process ends because of a change. */
  private isRestartWanted = false;

  /** Whether the program is going to end. */
  private isClosed = false;

  /** All timers that are waiting. */
  private readonly timers = new Set<NodeJS.Timeout>();

  /**
   * Prepares the keeper, and starts the node if the person wants it.
   *
   * @param dataDirectory The directory of Chatten.
   * @param nodeProgram Starts this program as a node.
   * @param handleChange Hears that something has changed.
   * @param rhythm All durations.
   */
  constructor(dataDirectory: string, nodeProgram: NodeProgram, handleChange: () => void, rhythm: NodeRhythm = STANDARD_NODE_RHYTHM) {

    // Keep the directory.
    this.dataDirectory = dataDirectory;

    // Everything of the Lite Client is in one folder.
    this.folderPath = join(dataDirectory, NODE_FOLDER);

    // Keep the way to a second process.
    this.nodeProgram = nodeProgram;

    // Keep the listener.
    this.handleChange = handleChange;

    // Keep the durations.
    this.rhythm = rhythm;

    // Go on as before.
    this.settings = readNodeSettings(dataDirectory);

    // Without an owner, the node has no deposit.
    this.depositOwner = readDepositOwner(dataDirectory);

    // The node also runs before somebody signs on.
    this.startIfWanted();
  }

  /**
   * Changes the choices.
   *
   * @param settings The new choices.
   * @returns Nothing.
   */
  changeSettings(settings: NodeSettings): void {

    // A click on the present choice changes nothing.
    if (!isDeepStrictEqual(settings, this.settings)) {

      // Count from now on.
      this.settings = settings;

      // Keep them for the next start.
      writeNodeSettings(this.dataDirectory, settings);

      // An old problem may be solved.
      this.lastProblem = NO_TEXT;

      // The pauses start again.
      this.accidentCount = NONE;

      // Every choice is part of the command, so the node has to start again.
      this.startAgain();
    }
  }

  /**
   * Changes whose data is held.
   *
   * @param accountName The open account.
   * @param people Everybody whom the account wants.
   * @returns Nothing.
   */
  changePeople(accountName: string, people: readonly NodePerson[]): void {

    // The windows show the names.
    this.people = people;

    // Only the addresses go to the Lite Client.
    const walletAddresses = this.listAddresses(people);

    // Other accounts of this computer keep their people.
    const nodePeople = readNodePeople(this.dataDirectory);

    // This is asked often, and changes rarely.
    if (!isDeepStrictEqual({ ...nodePeople, [accountName]: walletAddresses }, nodePeople)) {

      // Keep the list of this account.
      writeNodePeople(this.dataDirectory, { ...nodePeople, [accountName]: walletAddresses });

      // A running Lite Client notices the change by itself.
      this.writeChoices();
    }
  }

  /**
   * Forgets the names of people, because the account is closed. Their data stays.
   *
   * @returns Nothing.
   */
  forgetNames(): void {

    // The next account brings its own.
    this.people = [];
  }

  /**
   * Finds out where questions about Incordex can be asked.
   *
   * @param leastHeight The block that the Lite Client must know at least.
   * @returns The address of the Lite Client. It is absent while the Lite Client cannot answer.
   */
  readAddress(leastHeight: number): Optional<NetworkAddress> {

    // It needs a full node for everything that it does not hold.
    return this.report.isPresent && this.report.value.connectedNodeCount > NONE && this.report.value.blockHeight >= leastHeight ? createPresent(parseNetworkAddress(this.report.value.interfaceAddress)) : ABSENT;
  }

  /**
   * Tells to whom the deposit belongs.
   *
   * @returns The screen name, or an empty text without a deposit.
   */
  readDepositOwner(): string {

    // There is one deposit for each computer.
    return this.depositOwner;
  }

  /**
   * Reads how the deposit is.
   *
   * @returns The amounts. They are absent while the node does not know them.
   */
  readDeposit(): Optional<DepositReport> {

    // Without an answer, nothing is known.
    return this.report.isPresent ? readFirstDeposit(this.report.value, this.readWantedText()) : ABSENT;
  }

  /**
   * Changes the wanted deposit. The node brings it to the chain.
   *
   * @param ownerName The screen name to which the deposit belongs.
   * @param secretKey The key that owns the deposit.
   * @param amount The wanted total in units.
   * @returns Nothing.
   */
  changeDeposit(ownerName: string, secretKey: Uint8Array, amount: bigint): void {

    // The first start needs the folder.
    mkdirSync(this.folderPath, PRIVATE_FOLDER);

    // The wish comes before the key, so that the node never sees a key without a wish.
    replaceFile(nameDepositFile(this.folderPath), formatCoins(amount));

    // The key is only new for the first deposit.
    if (this.depositOwner === NO_TEXT) {

      // The Lite Client reads the digits.
      replaceFile(nameKeyFile(this.folderPath), convertBytesToHexadecimal(secretKey));

      // Remember whose deposit it is.
      this.changeDepositOwner(ownerName);
    }
  }

  /**
   * Decides whether held data takes part in the draws. A running node notices it.
   *
   * @param isWanted Whether the person wants it.
   * @returns Nothing.
   */
  changeHeldDataEarning(isWanted: boolean): void {

    // Without a deposit, nothing takes part.
    if (this.depositOwner !== NO_TEXT) {

      // The Lite Client reads one word.
      replaceFile(nameHeldDataFile(this.folderPath), isWanted ? HELD_DATA_EARNS : HELD_DATA_RESTS);

      // Show it.
      this.handleChange();
    }
  }

  /**
   * Takes the key away from the node, because the deposit is back.
   *
   * @returns Nothing.
   */
  forgetDeposit(): void {

    // The words of the person can bring the key back.
    rmSync(nameKeyFile(this.folderPath), WHOLE_FOLDER);

    // Nothing is wanted any more.
    rmSync(nameDepositFile(this.folderPath), WHOLE_FOLDER);

    // The next owner has to agree again.
    rmSync(nameHeldDataFile(this.folderPath), WHOLE_FOLDER);

    // The next deposit can belong to somebody else.
    this.changeDepositOwner(NO_TEXT);
  }

  /**
   * Describes the node for the windows.
   *
   * @param foundText What another computer of the same person has deposited, or an empty text.
   * @returns The state.
   */
  readView(foundText: string): NodeView {

    // Without a report, everything is zero.
    const facts = this.report.isPresent
      ? {
          blockHeight: this.report.value.blockHeight,
          searchedHeight: findSearchedHeight(this.report.value),
          heldByteLength: this.report.value.heldByteLength,
          isSpaceUsedUp: this.report.value.isSpaceUsedUp,
          problemText: this.report.value.problem,
        }
      : { blockHeight: NONE, searchedHeight: NONE, heldByteLength: NONE, isSpaceUsedUp: false, problemText: this.lastProblem };

    // Combine everything.
    return { ...facts, state: this.describeState(), settings: this.settings, people: this.describePeople(), hasUnusedData: !this.child.isPresent && this.depositOwner === NO_TEXT && existsSync(this.folderPath), rewards: this.describeRewards(foundText) };
  }

  /**
   * Deletes everything that the node has kept.
   *
   * @returns Nothing.
   */
  deleteData(): void {

    // A running node would write on, and the key of a deposit is still needed.
    if (!this.settings.isSwitchedOn && !this.child.isPresent && this.depositOwner === NO_TEXT) {

      // The choices of the people are in another file.
      rmSync(this.folderPath, WHOLE_FOLDER);

      // The button disappears.
      this.handleChange();
    }
  }

  /**
   * Ends the node together with the program.
   *
   * @returns Nothing.
   */
  close(): void {

    // Nothing starts again.
    this.isClosed = true;

    // Nobody waits any more.
    this.clearTimers();

    // The Lite Client saves everything and ends.
    this.endChild();
  }

  /**
   * Remembers to whom the deposit belongs, and starts the node again with or without its key.
   *
   * @param ownerName The screen name, or an empty text.
   * @returns Nothing.
   */
  private changeDepositOwner(ownerName: string): void {

    // Count from now on.
    this.depositOwner = ownerName;

    // Keep it for the next start.
    writeDepositOwner(this.dataDirectory, ownerName);

    // The key is part of the command.
    this.startAgain();
  }

  /**
   * Describes the deposit for the windows.
   *
   * @param foundText What another computer of the same person has deposited, or an empty text.
   * @returns The deposit and its rewards.
   */
  private describeRewards(foundText: string): RewardView {

    // Before the first answer, only the wish is known from its file.
    const emptyView: RewardView = {
      ownerName: this.depositOwner,
      wantedText: this.readWantedText(),
      depositedText: formatCoins(NO_COINS),
      isSettled: false,
      earnedText: formatCoins(NO_COINS),
      dailyText: formatCoins(NO_COINS),
      winCount: NONE,
      keptBlockCount: NONE,
      neededBlockCount: NONE,
      isEarningWithHeldData: this.isEarningWithHeldData(),
      answeredPieceCount: NONE,
      foundText,
      problemText: NO_TEXT,
    };

    // Everything else comes from the node.
    return this.report.isPresent ? describeEarnings(this.report.value, emptyView) : emptyView;
  }

  /**
   * Tells whether held data takes part in the draws.
   *
   * @returns True when the person has agreed.
   */
  private isEarningWithHeldData(): boolean {

    // Without a file, nobody has agreed.
    return existsSync(nameHeldDataFile(this.folderPath)) && readFileSync(nameHeldDataFile(this.folderPath), "utf8") === HELD_DATA_EARNS;
  }

  /**
   * Reads how many coins the person wants to deposit.
   *
   * @returns The amount in coins.
   */
  private readWantedText(): string {

    // The file belongs to the deposit.
    return this.depositOwner !== NO_TEXT && existsSync(nameDepositFile(this.folderPath)) ? readFileSync(nameDepositFile(this.folderPath), "utf8").trim() : formatCoins(NO_COINS);
  }

  /**
   * Lists the addresses of people.
   *
   * @param people The people.
   * @returns The addresses in the same order.
   */
  private listAddresses(people: readonly NodePerson[]): readonly string[] {

    // The names stay in Chatten.
    return people.map((person) => person.walletAddress);
  }

  /**
   * Writes whose data the Lite Client holds.
   *
   * @returns Nothing.
   */
  private writeChoices(): void {

    // Nobody needs the folder before the node was used once.
    if (this.settings.isSwitchedOn) {

      // The first start needs the folder.
      mkdirSync(this.folderPath, PRIVATE_FOLDER);

      // Replace the whole file.
      replaceFile(nameChoiceFile(this.folderPath), createChoiceLines(readNodePeople(this.dataDirectory)));
    }
  }

  /**
   * Starts the node, if the person wants it and it does not run.
   *
   * @returns Nothing.
   */
  private startIfWanted(): void {

    // Tests and some systems have no second process.
    if (this.settings.isSwitchedOn && !this.isClosed && !this.child.isPresent && this.nodeProgram.isPresent) {

      // Say whose data matters.
      this.writeChoices();

      // Blocks of an earlier chain would stop the node at once.
      preparePresentChain(this.folderPath);

      // Begin.
      this.startChild(this.nodeProgram.value);

      // Look at it again and again.
      this.scheduleLook();
    }
  }

  /**
   * Starts the second process.
   *
   * @param programWords Starts this program as a node.
   * @returns Nothing.
   */
  private startChild(programWords: readonly string[]): void {

    // The first word is the program.
    const [programPath = process.execPath, ...firstWords] = programWords;

    // A console window must not appear on Windows.
    const child: NodeProcess = spawn(programPath, [...firstWords, ...createNodeWords(this.settings, this.folderPath, this.depositOwner !== NO_TEXT)], { windowsHide: true });

    // Keep it.
    this.child = createPresent(child);

    // A healthy node runs for a while.
    const startTime = Date.now();

    // Errors explain why it has ended.
    let errorText = NO_TEXT;

    // Nobody reads the reports, but a full pipe would stop the process.
    child.stdout.resume();

    // Only the end matters.
    child.stderr.on("data", (chunk: Buffer) => {

      // The last line is enough.
      errorText = readLastLine(`${errorText}${chunk.toString()}`);
    });

    // The pipe breaks when the process ends first.
    child.stdin.on("error", () => NO_TEXT);

    // The program can be missing.
    child.on("error", (failure) => {

      // Say why.
      errorText = failure.message;

      // Nothing was started.
      this.processEnd(child, errorText, startTime);
    });

    // The process has ended for whatever reason.
    child.on("close", () => this.processEnd(child, errorText, startTime));
  }

  /**
   * Goes on after the process has ended.
   *
   * @param child The process that has ended.
   * @param problemText The reason, or an empty text.
   * @param startTime When the process was started.
   * @returns Nothing.
   */
  private processEnd(child: NodeProcess, problemText: string, startTime: number): void {

    // Two events can report the same end, and the next process may already run.
    if (this.child.isPresent && this.child.value === child) {

      // Make room for the next one.
      this.child = ABSENT;

      // The old state is over.
      this.report = ABSENT;

      // Nobody has to look any more.
      this.clearTimers();

      // Start again at once after a change, and later after an accident.
      this.continueAfterEnd(problemText, Date.now() - startTime > this.rhythm.healthyAfter);

      // After the end of the program, nobody looks any more.
      if (!this.isClosed) {

        // Show it.
        this.handleChange();
      }
    }
  }

  /**
   * Decides what follows the end of a process.
   *
   * @param problemText The reason, or an empty text.
   * @param wasHealthy Whether the process has worked for a while.
   * @returns Nothing.
   */
  private continueAfterEnd(problemText: string, wasHealthy: boolean): void {

    // The person has changed something, and the old process has made room.
    if (this.isRestartWanted) {

      // Once.
      this.isRestartWanted = false;

      // Begin with the new choices.
      this.startIfWanted();
    } else if (this.settings.isSwitchedOn && !this.isClosed) {

      // Keep the reason for the window.
      this.lastProblem = problemText;

      // Count accidents that follow each other.
      this.accidentCount = wasHealthy ? NONE : this.accidentCount + ONE;

      // The first pause belongs to the first accident.
      const pausePosition = Math.min(Math.max(this.accidentCount - ONE, NONE), this.rhythm.restartPauses.length - ONE);

      // Try again without an end.
      this.wait(readElement(this.rhythm.restartPauses, pausePosition), () => this.startIfWanted());
    }
  }

  /**
   * Lets new choices count.
   *
   * @returns Nothing.
   */
  private startAgain(): void {

    // A pause after an accident is over.
    this.clearTimers();

    // Only one process can use the folder.
    if (this.child.isPresent) {

      // Go on after its end.
      this.isRestartWanted = true;

      // Ask for the end.
      this.endChild();
    } else {

      // Nobody is in the way.
      this.startIfWanted();
    }

    // The window shows the new choice.
    this.handleChange();
  }

  /**
   * Asks the process to end.
   *
   * @returns Nothing.
   */
  private endChild(): void {

    // It may have ended already.
    if (this.child.isPresent) {

      // Keep it for later.
      const child = this.child.value;

      // The Lite Client ends when nobody can write to it any more.
      child.stdin.end();

      // Somebody may wait for the new choices.
      if (!this.isClosed) {

        // Force it after a while.
        this.wait(this.rhythm.patience, () => child.kill());
      }
    }
  }

  /**
   * Waits, and then does something.
   *
   * @param pause How long.
   * @param action What follows.
   * @returns Nothing.
   */
  private wait(pause: number, action: () => void): void {

    // The timer has to be known when the program ends.
    const timer = setTimeout(() => {

      // It is over.
      this.timers.delete(timer);

      // Go on.
      action();
    }, pause);

    // Remember it.
    this.timers.add(timer);
  }

  /**
   * Stops everything that waits.
   *
   * @returns Nothing.
   */
  private clearTimers(): void {

    // No action follows any more.
    this.stopTimers();

    // Nothing is left.
    this.timers.clear();
  }

  /**
   * Stops the timers, but keeps them in the list.
   *
   * @returns Nothing.
   */
  private stopTimers(): void {

    // A timer that is over does not mind.
    this.timers.forEach((timer) => clearTimeout(timer));
  }

  /**
   * Looks at the node soon.
   *
   * @returns Nothing.
   */
  private scheduleLook(): void {

    // The Lite Client answers over a channel of its own.
    this.wait(this.rhythm.lookPause, () => {

      // The answer takes a moment.
      this.look().catch((failure: unknown) => console.error(failure));
    });
  }

  /**
   * Asks the node how it is.
   *
   * @returns A promise that resolves after the answer.
   */
  private async look(): Promise<void> {

    // Another process may have taken over during the question.
    const askedChild = this.child;

    // The folder leads to the running Lite Client.
    const status = await readLiteStatus({ headerFilePath: nameHeaderFile(this.folderPath) });

    // An answer that comes too late says nothing.
    if (askedChild.isPresent && this.child === askedChild && !this.isClosed) {

      // A busy node keeps its last state.
      this.noteReport(status.state === "running" ? createPresent(status) : this.report);

      // Look again.
      this.scheduleLook();
    }
  }

  /**
   * Notes how the node is.
   *
   * @param report The newest state.
   * @returns Nothing.
   */
  private noteReport(report: Optional<LiteReport>): void {

    // Most answers are the same as before.
    if (!isDeepStrictEqual(report, this.report)) {

      // Keep it.
      this.report = report;

      // Show it.
      this.handleChange();
    }
  }

  /**
   * Names the state.
   *
   * @returns The state for the windows.
   */
  private describeState(): NodeState {

    // The choice of the person comes first.
    if (!this.settings.isSwitchedOn) {

      // Nothing runs, or nothing will run in a moment.
      return "off";
    }

    // Without an answer, there is a pause or a start.
    if (!this.report.isPresent) {

      // A process that has just started is no problem.
      return this.child.isPresent ? "starting" : "stopped";
    }

    // Nothing works without a full node.
    if (this.report.value.connectedNodeCount === NONE) {

      // The address may be wrong.
      return "lonely";
    }

    // Everything has to be searched and loaded.
    return this.report.value.missingPieceCount > NONE || findSearchedHeight(this.report.value) < this.report.value.blockHeight - ONE ? "catching-up" : "ready";
  }

  /**
   * Describes what is held for everybody.
   *
   * @returns The people in the same order.
   */
  private describePeople(): readonly HeldPersonView[] {

    // Each person is one choice.
    return this.people.map((person) => this.describePerson(person));
  }

  /**
   * Describes what is held for one person.
   *
   * @param person The person.
   * @returns The numbers.
   */
  private describePerson(person: NodePerson): HeldPersonView {

    // The Lite Client knows only the address.
    const choice = this.findChoice(createChoiceText(person.walletAddress));

    // A new choice is not in the state yet.
    return { screenName: person.screenName, isOwn: person.isOwn, heldByteLength: choice.isPresent ? choice.value.heldByteLength : NONE, missingPieceCount: choice.isPresent ? choice.value.missingPieceCount : NONE };
  }

  /**
   * Finds the state of a choice.
   *
   * @param choiceText The choice.
   * @returns The state, or an absent value.
   */
  private findChoice(choiceText: string): Optional<LiteChoiceStatus> {

    // Without a node, nothing is known.
    return this.report.isPresent ? findFirst(this.report.value.choices, (choice) => choice.choice === choiceText) : ABSENT;
  }
}
