/**
 * Lets lines wait for each other, so that no server is flooded.
 *
 * Servers read lines slowly and end the connection when too many wait. No server tells its limits, but each one
 * answers a PING only after everything before it. So a few lines leave, and the next ones wait for the answer.
 */

// The shared tool for lists.
import { findFirst, readElement } from "@incordex/primitives";

/**
 * How urgent a line is.
 *
 * - `fleeting`: worthless a moment later. It leaves at once or never.
 * - `message`: somebody waits for it.
 * - `status`: receipts, away messages and names of pictures.
 * - `question`: who is online.
 * - `picture`: long and never urgent.
 */
export type LineUrgency = "fleeting" | "message" | "status" | "question" | "picture";

/** The kinds that can wait, the most urgent one first. */
const WAITING_URGENCIES = ["message", "status", "question", "picture"] as const;

/** A kind that can wait. */
export type WaitingUrgency = (typeof WAITING_URGENCIES)[number];

/** The most lines on their way. Every known server takes five at once. */
const MAXIMUM_LINES_ON_THEIR_WAY = 5;

/** The most bytes on their way. The smallest known limit of a server is four times as large. */
const MAXIMUM_BYTES_ON_THEIR_WAY = 2_048;

/** Pictures leave one line at a time, so that a message never waits for long. */
const MAXIMUM_PICTURE_LINES_ON_THEIR_WAY = 1;

/** With so many lines on their way, the server is asked, although nothing waits yet. */
const LINES_BEFORE_QUESTION = 3;

/** Asks the server to answer when it has read everything. */
const QUESTION_LINE = "PING chatten";

/** Nothing. */
const NONE = 0;

/** One more. */
const ONE_LINE = 1;

/** How much has left. */
interface LineCount {

  /** The lines. */
  readonly lineCount: number;

  /** Their bytes. */
  readonly byteCount: number;
}

/** Nothing has left. */
const EMPTY_COUNT: LineCount = { lineCount: NONE, byteCount: NONE };

/** Everything that waits for the server. */
export class LineQueue {

  /** Gives a line to the connection. */
  private readonly writeLine: (lineText: string) => void;

  /** Hears that the server owes an answer. */
  private readonly handleQuestion: () => void;

  /** The waiting lines of each kind. */
  private readonly waitingLines: Readonly<Record<WaitingUrgency, string[]>> = { message: [], status: [], question: [], picture: [] };

  /** What has left so far. */
  private sent = EMPTY_COUNT;

  /** What had left before the present question. */
  private asked = EMPTY_COUNT;

  /** What the server has certainly read. */
  private confirmed = EMPTY_COUNT;

  /** Whether the server owes an answer. */
  private isAsking = false;

  /**
   * Creates an empty queue.
   *
   * @param writeLine Gives a line to the connection.
   * @param handleQuestion Hears that the server owes an answer.
   */
  constructor(writeLine: (lineText: string) => void, handleQuestion: () => void) {

    // Keep the way out.
    this.writeLine = writeLine;

    // Keep the listener.
    this.handleQuestion = handleQuestion;
  }

  /**
   * Counts the lines that the server has perhaps not read yet.
   *
   * @returns The number of lines.
   */
  get unreadLineCount(): number {

    // Everything after the last answer is uncertain.
    return this.sent.lineCount - this.confirmed.lineCount;
  }

  /**
   * Sends a line as soon as the server can take it.
   *
   * @param lineText The line.
   * @param urgency How urgent it is.
   * @returns Nothing.
   */
  send(lineText: string, urgency: LineUrgency): void {

    // Fleeting lines must not wait.
    if (urgency !== "fleeting") {

      // Stand in line.
      this.waitingLines[urgency].push(lineText);

      // Perhaps nobody is in front.
      this.sendWaitingLines();
    } else if (!this.findNextUrgency().isPresent && this.hasRoom(lineText, MAXIMUM_LINES_ON_THEIR_WAY)) {

      // Let it slip through.
      this.write(lineText);
    }
  }

  /**
   * Forgets waiting lines of one kind.
   *
   * @param urgency The kind.
   * @returns Nothing.
   */
  drop(urgency: WaitingUrgency): void {

    // What has left already cannot come back.
    this.waitingLines[urgency].splice(NONE);
  }

  /**
   * Asks the server for a sign of life, unless it owes one already.
   *
   * @returns Nothing.
   */
  ask(): void {

    // One question at a time is enough.
    if (!this.isAsking) {

      // Remember what the answer will prove.
      this.asked = this.sent;

      // Wait for the answer.
      this.isAsking = true;

      // Ask.
      this.writeLine(QUESTION_LINE);

      // Somebody watches how long it takes.
      this.handleQuestion();
    }
  }

  /**
   * Notes that the server has answered.
   *
   * @returns Nothing.
   */
  noteAnswer(): void {

    // Everything before the question has been read.
    this.confirmed = this.asked;

    // The next question is allowed.
    this.isAsking = false;

    // There is room again.
    this.sendWaitingLines();
  }

  /**
   * Sends as many waiting lines as the server can take.
   *
   * @returns Nothing.
   */
  private sendWaitingLines(): void {

    // The most urgent kind goes first.
    this.sendNextLine();

    // Ask when something still waits, or soon could.
    if (this.findNextUrgency().isPresent || this.unreadLineCount >= LINES_BEFORE_QUESTION) {

      // The answer makes room.
      this.ask();
    }
  }

  /**
   * Sends the next line, and all that follow, as long as there is room.
   *
   * @returns Nothing.
   */
  private sendNextLine(): void {

    // The queue can be empty.
    const urgency = this.findNextUrgency();

    // A line leaves only when there is room.
    if (urgency.isPresent && this.hasRoom(readElement(this.waitingLines[urgency.value], NONE), urgency.value === "picture" ? MAXIMUM_PICTURE_LINES_ON_THEIR_WAY : MAXIMUM_LINES_ON_THEIR_WAY)) {

      // Take it out and send it.
      this.write(readElement(this.waitingLines[urgency.value].splice(NONE, ONE_LINE), NONE));

      // Look at the next one.
      this.sendNextLine();
    }
  }

  /**
   * Finds the most urgent kind that waits.
   *
   * @returns The kind, or an absent value when nothing waits.
   */
  private findNextUrgency(): ReturnType<typeof findFirst<WaitingUrgency>> {

    // The list is in the right order.
    return findFirst(WAITING_URGENCIES, (urgency) => this.waitingLines[urgency].length > NONE);
  }

  /**
   * Checks whether there is room for a line.
   *
   * @param lineText The line.
   * @param maximumLineCount How many can be on their way.
   * @returns True when it can leave.
   */
  private hasRoom(lineText: string, maximumLineCount: number): boolean {

    // These are perhaps still unread.
    const lineCount = this.unreadLineCount;

    // So many bytes would be on their way.
    const byteCount = this.sent.byteCount - this.confirmed.byteCount + Buffer.byteLength(lineText);

    // A long line may leave alone, otherwise it would wait forever.
    return lineCount === NONE || (lineCount < maximumLineCount && byteCount <= MAXIMUM_BYTES_ON_THEIR_WAY);
  }

  /**
   * Gives a line to the connection and counts it.
   *
   * @param lineText The line.
   * @returns Nothing.
   */
  private write(lineText: string): void {

    // It counts from now on.
    this.sent = { lineCount: this.sent.lineCount + ONE_LINE, byteCount: this.sent.byteCount + Buffer.byteLength(lineText) };

    // Let it go.
    this.writeLine(lineText);
  }
}
