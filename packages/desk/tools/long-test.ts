/**
 * Lets two people chat for hours while their networks break again and again, and counts what gets lost.
 *
 * Usage: bun run long-test <minutes> <shortest pause in seconds> <longest pause in seconds>
 *
 * The pauses are the time between two troubles of one network. ERGO_PATH has to name the IRC server.
 */

// The native tools, the desk and the world.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Desk, STANDARD_DESK_RHYTHM } from "@chatten/desk";
import type { ConnectionGapView, ConnectionView, DeskEvent, DeskPhase, MessageView, ResumeVisitCommand } from "@chatten/desk-protocol";
import { PLAIN_STYLE } from "@chatten/messages";
import { BreakableNetwork, LOCAL_HOST, startIrcWorld } from "@chatten/test-world";
import { ABSENT, createPresent, type Optional, readElement } from "@incordex/primitives";

/** Nobody listens at this port, so everything has to travel over IRC. */
const DEAD_PORT = 1;

/** Milliseconds in a second. */
const SECOND = 1_000;

/** Milliseconds in a minute. */
const MINUTE = 60_000;

/** Bytes in a megabyte. */
const MEGABYTE = 1_048_576;

/** How often both people write. */
const WRITING_PAUSE = 20_000;

/** How often the numbers are shown. */
const REPORT_PAUSE = 300_000;

/** The pause between two looks at the state. */
const LOOK_PAUSE = 200;

/** The longest wait for a sign-on. */
const SIGN_ON_LIMIT = 20_000;

/** The last trouble needs so long to heal. The longest pause between attempts is two and a half minutes. */
const HEALING_PAUSE = 240_000;

/** The longest time that a network stays frozen or away. */
const LONGEST_TROUBLE = 90_000;

/** The shortest time. */
const SHORTEST_TROUBLE = 3_000;

/** The duration when nobody names another one: eight hours. */
const STANDARD_MINUTES = "480";

/** The shortest pause between two troubles, in seconds. */
const STANDARD_SHORTEST_PAUSE = "60";

/** The longest one. */
const STANDARD_LONGEST_PAUSE = "600";

/** Where the arguments start. The first two are the runtime and this file. */
const FIRST_ARGUMENT = 2;

/** The start of every count, and the first position. */
const START = 0;

/** One more, or one less. */
const ONE = 1;

/** The exit code when everything is good. */
const SUCCESS_EXIT_CODE = 0;

/** The exit code when something is missing. */
const FAILURE_EXIT_CODE = 1;

/** The width of the time in each line. */
const LONGEST_TIME_TEXT = 6;

/** The password of both people. */
const PASSWORD = "correct-horse";

/** What can happen to a network. */
type Trouble = "cut" | "freeze" | "away" | "silent-death" | "restart";

/** All troubles. */
const TROUBLES: readonly Trouble[] = ["cut", "freeze", "away", "silent-death", "restart"];

/**
 * Lists the reasons of gaps.
 *
 * @param gaps The gaps.
 * @returns What a person can read about each of them.
 */
function listProblemTexts(gaps: readonly ConnectionGapView[]): readonly string[] {

  // Keep the order.
  return gaps.map((gap) => gap.problem.text);
}

/** One person with a network of their own. */
class Chatter {

  /** The screen name. */
  readonly screenName: string;

  /** The network. */
  readonly network: BreakableNetwork;

  /** How many messages this person has written. */
  writtenCount = START;

  /** The newest phase. */
  phase: DeskPhase = "signed-off";

  /** The files. */
  private readonly directory = mkdtempSync(join(tmpdir(), "chatten-long-"));

  /** What the next desk needs after a crash. */
  private memory: Optional<ResumeVisitCommand> = ABSENT;

  /** Every message that has arrived: its identifier and its text. */
  private readonly arrivedTexts = new Map<string, string>();

  /** The newest state of the connection. */
  private connection: Optional<ConnectionView> = ABSENT;

  /** How many troubles of each kind there were. */
  private readonly troubleCounts = new Map<Trouble, number>();

  /** How many doors were heard. */
  private doorCount = START;

  /** How often the visit ended although nobody wanted it. */
  private signOffCount = START;

  /** The desk. */
  private desk: Desk;

  /**
   * Creates a person.
   *
   * @param screenName The screen name.
   * @param network The open network.
   */
  constructor(screenName: string, network: BreakableNetwork) {

    // Keep the name.
    this.screenName = screenName;

    // Keep the network.
    this.network = network;

    // Open the first desk.
    this.desk = this.openDesk();
  }

  /**
   * Signs on with a new name, and makes a key.
   *
   * @param buddyName The other person.
   * @returns A promise that resolves when everything works.
   */
  async signOn(buddyName: string): Promise<void> {

    // Tell where the servers are.
    await this.desk.executeCommand({ kind: "change-settings", settings: { ircHost: LOCAL_HOST, ircPort: this.network.port, nodeHost: LOCAL_HOST, nodePort: DEAD_PORT } });

    // Ask for the name.
    await this.desk.executeCommand({ kind: "sign-on", screenName: this.screenName, password: PASSWORD, isRegistration: true, isByHand: true });

    // The server confirms it.
    await this.waitForPhase("choosing-key", Date.now() + SIGN_ON_LIMIT);

    // Make the key.
    await this.desk.executeCommand({ kind: "create-key" });

    // The account opens.
    await this.waitForPhase("online", Date.now() + SIGN_ON_LIMIT);

    // Put the other one on the list.
    await this.desk.executeCommand({ kind: "add-buddy", screenName: buddyName, groupName: "Buddies" });
  }

  /**
   * Writes the next message.
   *
   * @param buddyName The other person.
   * @returns A promise that resolves when the desk has it.
   */
  async write(buddyName: string): Promise<void> {

    // The number makes each text different.
    this.writtenCount += ONE;

    // The desk decides when it leaves.
    await this.desk.executeCommand({ kind: "send-message", screenName: buddyName, text: `${this.screenName} ${this.writtenCount}`, style: PLAIN_STYLE, reference: "" });
  }

  /**
   * Makes trouble.
   *
   * @param trouble The kind of trouble.
   * @returns A promise that resolves when the trouble is over.
   */
  async suffer(trouble: Trouble): Promise<void> {

    // Count it.
    this.troubleCounts.set(trouble, (this.troubleCounts.get(trouble) ?? START) + ONE);

    // Tell it.
    print(`${this.screenName}: ${trouble}`);

    // Each kind is different.
    switch (trouble) {
      case "cut":
        this.network.cut();
        break;
      case "silent-death":
        this.network.killSilently();
        break;
      case "restart":
        await this.restartDesk();
        break;
      case "freeze":
        this.network.freeze();
        await Bun.sleep(chooseBetween(SHORTEST_TROUBLE, LONGEST_TROUBLE));
        this.network.repair();
        break;
      case "away":
        this.network.takeAway();
        await Bun.sleep(chooseBetween(SHORTEST_TROUBLE, LONGEST_TROUBLE));
        this.network.repair();
        break;
    }
  }

  /**
   * Describes everything that happened so far.
   *
   * @returns One line.
   */
  describe(): string {

    // Put the troubles into one text.
    const troubleText = Array.from(this.troubleCounts, ([trouble, count]) => `${trouble} ${count}`).join(", ");

    // The last reason explains why somebody is not online.
    const problemText = this.connection.isPresent ? listProblemTexts(this.connection.value.gaps).join(" ") : "";

    // The log starts again with each desk.
    const gapText = this.connection.isPresent ? `${this.connection.value.gapCount} gaps of ${Math.round(this.connection.value.gapMilliseconds / SECOND)} s since the last start` : "no connection yet";

    // Return the numbers.
    return `${this.screenName}: ${this.phase}, wrote ${this.writtenCount}, got ${this.countArrivedTexts()} (${this.arrivedTexts.size} with repetitions), ${this.doorCount} doors, ${this.signOffCount} times signed off, ${gapText}; ${troubleText}; ${problemText}`;
  }

  /**
   * Checks whether everything of the other person has arrived once.
   *
   * @param expectedCount How many messages the other person has written.
   * @returns True when nothing is missing, nothing is there twice, and the person is online.
   */
  isComplete(expectedCount: number): boolean {

    // All three belong to staying connected.
    return this.phase === "online" && this.signOffCount === START && this.arrivedTexts.size === expectedCount && this.countArrivedTexts() === expectedCount;
  }

  /**
   * Ends the program of this person.
   *
   * @returns Nothing.
   */
  close(): void {

    // Say goodbye.
    this.desk.close();

    // Take the network down.
    this.network.close();
  }

  /**
   * Opens a desk with the files of the person.
   *
   * @returns The desk, with the durations of the finished program.
   */
  private openDesk(): Desk {

    // The standard rhythm is what has to be tested.
    const desk: Desk = new Desk(
      this.directory,
      (event) => this.noteEvent(event),
      STANDARD_DESK_RHYTHM,
      (memory) => {

        // The next desk gets the last one.
        this.memory = memory;
      },
    );

    // Return it.
    return desk;
  }

  /**
   * Ends the desk without a goodbye to the server, and starts the next one, as the native part does after a crash.
   *
   * @returns A promise that resolves when the new desk is open.
   */
  private async restartDesk(): Promise<void> {

    // Closing forgets it.
    const { memory } = this;

    // The server hears no goodbye.
    this.network.cut();

    // The desk is gone.
    this.desk.close();

    // Start the next one.
    this.desk = this.openDesk();

    // Without a finished sign-on, there is nothing to go on with.
    if (memory.isPresent) {

      // Go on.
      await this.desk.executeCommand(memory.value);
    }
  }

  /**
   * Notes what the windows would show.
   *
   * @param event The event.
   * @returns Nothing.
   */
  private noteEvent(event: DeskEvent): void {

    // Only three kinds matter.
    if (event.kind === "conversation") {

      // Look for new messages.
      this.noteMessages(event.messages);
    } else if (event.kind === "chime" && (event.chime === "door-open" || event.chime === "door-close")) {

      // Somebody hears a door.
      this.doorCount += ONE;
    } else if (event.kind === "snapshot") {

      // Nobody signs off by hand here.
      this.signOffCount += event.snapshot.phase === "signed-off" && this.phase !== "signed-off" ? ONE : START;

      // Keep the phase.
      this.phase = event.snapshot.phase;

      // Keep the connection.
      this.connection = createPresent(event.snapshot.connection);
    }
  }

  /**
   * Notes the messages of the other person.
   *
   * @param messages The messages of the chat.
   * @returns Nothing.
   */
  private noteMessages(messages: readonly MessageView[]): void {

    // The identifier shows whether a text came twice.
    messages.forEach(({ message, isOwn }) => isOwn || this.arrivedTexts.set(message.identifier, message.text));
  }

  /**
   * Counts the different texts that have arrived.
   *
   * @returns The number.
   */
  private countArrivedTexts(): number {

    // A set keeps each text once.
    return new Set(this.arrivedTexts.values()).size;
  }

  /**
   * Waits for a phase.
   *
   * @param phase The phase.
   * @param deadline When to give up.
   * @returns A promise that resolves in this phase.
   */
  private async waitForPhase(phase: DeskPhase, deadline: number): Promise<void> {

    // Do not wait forever.
    if (Date.now() > deadline) {

      // The test makes no sense without a good start.
      throw new Error(`${this.screenName} is ${this.phase} and never ${phase}.`);
    }

    // Look again after a pause.
    if (this.phase !== phase) {

      // Give the server some time.
      await Bun.sleep(LOOK_PAUSE);

      // Look again.
      await this.waitForPhase(phase, deadline);
    }
  }
}

/** When the test has started. */
const startedAt = Date.now();

/**
 * Prints a line with the time since the start.
 *
 * @param text The line.
 * @returns Nothing.
 */
function print(text: string): void {

  // Minutes are exact enough.
  console.log(`${((Date.now() - startedAt) / MINUTE).toFixed(ONE).padStart(LONGEST_TIME_TEXT)} min  ${text}`);
}

/**
 * Chooses a number by chance.
 *
 * @param lowest The lowest number.
 * @param highest The highest number.
 * @returns A number between both.
 */
function chooseBetween(lowest: number, highest: number): number {

  // Every number is equally likely.
  return lowest + Math.random() * (highest - lowest);
}

/**
 * Reads a number from the command line.
 *
 * @param position The position of the argument.
 * @param standardText The number when it is missing.
 * @returns The number.
 */
function readNumber(position: number, standardText: string): number {

  // Arguments are texts.
  return Number(process.argv.at(FIRST_ARGUMENT + position) ?? standardText);
}

/**
 * Makes one trouble after the other.
 *
 * @param chatter The person.
 * @param pauses The shortest and the longest pause between two troubles.
 * @param endsAt When the troubles stop.
 * @returns A promise that resolves after the last one.
 */
async function makeTrouble(chatter: Chatter, pauses: readonly [number, number], endsAt: number): Promise<void> {

  // Nobody knows when it comes.
  await Bun.sleep(chooseBetween(...pauses));

  // The end needs time to heal.
  if (Date.now() < endsAt) {

    // Nobody knows what comes.
    await chatter.suffer(readElement(TROUBLES, Math.floor(chooseBetween(START, TROUBLES.length))));

    // Wait for the next one.
    await makeTrouble(chatter, pauses, endsAt);
  }
}

/**
 * Prints one line for each person.
 *
 * @param chatters The people.
 * @returns Nothing.
 */
function printPeople(chatters: readonly Chatter[]): void {

  // Each person knows the own numbers.
  chatters.forEach((chatter) => print(chatter.describe()));
}

/**
 * Prints the numbers of everybody.
 *
 * @param chatters The people.
 * @returns Nothing.
 */
function report(chatters: readonly Chatter[]): void {

  // Only what is still needed counts.
  Bun.gc(true);

  // The memory must not grow.
  print(`memory: ${(process.memoryUsage().heapUsed / MEGABYTE).toFixed(ONE)} MB`);

  // Go on with the people.
  printPeople(chatters);
}

/** How long both people chat. */
const duration = readNumber(START, STANDARD_MINUTES) * MINUTE;

/** The pauses between two troubles. */
const troublePauses = [readNumber(ONE, STANDARD_SHORTEST_PAUSE) * SECOND, readNumber(ONE + ONE, STANDARD_LONGEST_PAUSE) * SECOND] as const;

/** The server. */
const ircWorld = await startIrcWorld();

/** The first person. */
const ada = new Chatter("Ada", await new BreakableNetwork(ircWorld.port).open());

/** The second person. */
const ben = new Chatter("Ben", await new BreakableNetwork(ircWorld.port).open());

// Both sign on.
await Promise.all([ada.signOn("Ben"), ben.signOn("Ada")]);

/** Both write all the time. */
const writingTimer = setInterval(() => {

  // The answer comes later or never, so nobody waits for it.
  Promise.all([ada.write("Ben"), ben.write("Ada")]).catch((failure: unknown) => console.error(failure));
}, WRITING_PAUSE);

/** The numbers come from time to time. */
const reportTimer = setInterval(() => report([ada, ben]), REPORT_PAUSE);

/** When the troubles stop. */
const troubleEndsAt = Date.now() + duration;

// Both networks break on their own.
await Promise.all([makeTrouble(ada, troublePauses, troubleEndsAt), makeTrouble(ben, troublePauses, troubleEndsAt)]);

// Nobody writes any more.
clearInterval(writingTimer);

// The last trouble has to heal.
print("no more trouble");

// This is longer than every pause between two attempts.
await Bun.sleep(HEALING_PAUSE);

// Stop the regular numbers.
clearInterval(reportTimer);

// Show the last ones.
report([ada, ben]);

/** Whether everything has arrived. */
const isGood = ada.isComplete(ben.writtenCount) && ben.isComplete(ada.writtenCount);

// Say it clearly.
print(isGood ? "PASSED: both are online, and every message arrived once." : "FAILED: see the numbers above.");

// Everybody goes home.
ada.close();

// The other one too.
ben.close();

// Stop the server.
ircWorld.close();

// Timers would keep the program alive.
process.exit(isGood ? SUCCESS_EXIT_CODE : FAILURE_EXIT_CODE);
