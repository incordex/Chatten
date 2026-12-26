/**
 * A small IRC server that makes trouble when a test wants it. It behaves like servers other than Ergo.
 */

// The native sockets.
import { type AddressInfo, createServer, type Socket } from "node:net";
import { LOCAL_HOST } from "./incordex-world.ts";

/** The system chooses a free port. */
const ANY_PORT = 0;

/** Ends each line. */
const LINE_END = "\r\n";

/** A server that reads everything at once. */
const NO_PAUSE = 0;

/** The server hangs up when more lines wait. This is the limit of common servers. */
const MAXIMUM_WAITING_LINES = 20;

/** The start of a list. */
const FIRST_POSITION = 0;

/** One line. */
const ONE_LINE = 1;

/** Separates the words of a line. */
const WORD_SEPARATOR = " ";

/** Nothing. */
const NO_TEXT = "";

/** Stands in front of a text. */
const TEXT_MARK = ":";

/** This word of the service ends the older connection, and leaves the rest to the visitor. */
const WORD_WITHOUT_NAME = "GHOST";

/** What the server can do. */
const ABILITIES = "sasl=PLAIN account-tag message-tags draft/account-registration=before-connect";

/** Abilities without the service for passwords. */
const ABILITIES_WITHOUT_SERVICES = "account-tag message-tags";

/** How the server behaves. A test changes it at any time. */
export interface StubbornBehavior {

  /** The nickname that still belongs to an older connection, or an empty text. */
  takenName: string;

  /** Whether a living program holds that connection. */
  isHolderAlive: boolean;

  /** The word that takes the name back, or an empty text when nothing does. */
  takingWord: string;

  /** Whether the service for passwords refuses everybody. */
  isPasswordRefused: boolean;

  /** Whether the service for passwords is away. */
  isServiceMissing: boolean;

  /** Whether the server loses the connection before it confirms a new name. */
  isRegistrationLost: boolean;

  /** What the server says to everybody before it hangs up, or an empty text. */
  farewellText: string;

  /** How long the server needs for one line, in milliseconds. */
  readingPause: number;
}

/** A running server. */
export interface StubbornServer {

  /** Where it listens. */
  readonly port: number;

  /** How it behaves. */
  readonly behavior: StubbornBehavior;

  /** The names that exist. */
  readonly accountNames: Set<string>;

  /** Every line that arrived, over all connections. */
  readonly receivedLines: string[];

  /** Hangs up on everybody. */
  readonly hangUp: () => void;

  /** Ends the server. */
  readonly close: () => void;
}

/** One visitor of the server. */
class Visitor {

  /** The connection. */
  private readonly socket: Socket;

  /** The server. */
  private readonly server: Omit<StubbornServer, "port" | "hangUp" | "close">;

  /** The nickname. */
  private nickname = NO_TEXT;

  /** Whether the sign-on is finished. */
  private isWelcome = false;

  /** The lines that a slow server has not read yet. */
  private readonly waitingLines: string[] = [];

  /** The start of a line whose end is not here yet. */
  private incompleteLine = NO_TEXT;

  /**
   * Receives a visitor.
   *
   * @param socket The connection.
   * @param server The server.
   */
  constructor(socket: Socket, server: Omit<StubbornServer, "port" | "hangUp" | "close">) {

    // Keep the connection.
    this.socket = socket;

    // Keep the server.
    this.server = server;

    // Read text instead of bytes.
    socket.setEncoding("utf8");

    // A visitor can leave at any time.
    socket.on("error", () => socket.destroy());

    // Answer everything.
    socket.on("data", (piece) => this.processText(String(piece)));

    // Some servers say goodbye before anything else.
    this.sayGoodbye();
  }

  /**
   * Hangs up when the server does not want anybody.
   *
   * @returns Nothing.
   */
  private sayGoodbye(): void {

    // Most of the time, everybody is welcome.
    if (this.server.behavior.farewellText !== NO_TEXT) {

      // Explain it and hang up.
      this.socket.end(`ERROR :${this.server.behavior.farewellText}${LINE_END}`);
    }
  }

  /**
   * Cuts text into lines.
   *
   * @param text The next piece.
   * @returns Nothing.
   */
  private processText(text: string): void {

    // The last piece has no end yet.
    const lines = `${this.incompleteLine}${text}`.split(LINE_END);

    // Keep it for the next time.
    this.incompleteLine = lines.pop() ?? NO_TEXT;

    // A slow server lets them wait.
    if (this.server.behavior.readingPause === NO_PAUSE) {

      // Answer the others.
      this.answerAll(lines);
    } else {

      // Read them later.
      this.keepWaiting(lines);
    }
  }

  /**
   * Lets lines wait, and hangs up when there are too many.
   *
   * @param lines The lines.
   * @returns Nothing.
   */
  private keepWaiting(lines: readonly string[]): void {

    // Only the first line starts the reading.
    const isIdle = this.waitingLines.length === FIRST_POSITION;

    // They stand at the end.
    this.waitingLines.push(...lines);

    // Nobody may send more than the server can hold.
    if (this.waitingLines.length > MAXIMUM_WAITING_LINES) {

      // Every common server does this.
      this.socket.end(`ERROR :Excess Flood${LINE_END}`);
    } else if (isIdle) {

      // Start to read.
      this.readSlowly();
    }
  }

  /**
   * Reads one waiting line after a pause, and then the next one.
   *
   * @returns Nothing.
   */
  private readSlowly(): void {

    // The line keeps its place until it is read.
    setTimeout(() => {

      // Take it out.
      this.answerAll(this.waitingLines.splice(FIRST_POSITION, ONE_LINE));

      // Go on as long as something waits.
      if (this.waitingLines.length > FIRST_POSITION) {

        // Read the next one.
        this.readSlowly();
      }
    }, this.server.behavior.readingPause);
  }

  /**
   * Answers several lines.
   *
   * @param lines The lines.
   * @returns Nothing.
   */
  private answerAll(lines: readonly string[]): void {

    // Keep the order.
    lines.forEach((line) => this.answer(line));
  }

  /**
   * Answers one line.
   *
   * @param line The line.
   * @returns Nothing.
   */
  private answer(line: string): void {

    // Tests look at the lines later.
    this.server.receivedLines.push(line);

    // The first word is the command.
    const [command = NO_TEXT, firstParameter = NO_TEXT, secondParameter = NO_TEXT, thirdParameter = NO_TEXT] = line.split(WORD_SEPARATOR);

    // Everything else is ignored.
    switch (command) {
      case "CAP":
        this.negotiate(firstParameter, line);
        break;
      case "NICK":
        this.takeName(firstParameter);
        break;
      case "REGISTER":
        this.register(firstParameter);
        break;
      case "AUTHENTICATE":
        this.authenticate(firstParameter);
        break;
      case "PRIVMSG":
        this.serveName(secondParameter.replace(TEXT_MARK, NO_TEXT), thirdParameter);
        break;
      case "NOTICE":
        this.answerForHolder();
        break;
      case "PING":
        this.say(`PONG stubborn ${firstParameter}`);
        break;
      default:
        break;
    }
  }

  /**
   * Negotiates abilities.
   *
   * @param step The step.
   * @param line The whole line.
   * @returns Nothing.
   */
  private negotiate(step: string, line: string): void {

    // Each step has its own answer.
    switch (step) {
      case "LS":
        this.say(`CAP * LS :${this.server.behavior.isServiceMissing ? ABILITIES_WITHOUT_SERVICES : ABILITIES}`);
        break;
      case "REQ":
        this.say(`CAP * ACK ${line.slice("CAP REQ ".length)}`);
        break;
      default:
        this.welcome();
        break;
    }
  }

  /**
   * Gives a nickname.
   *
   * @param nickname The wanted name.
   * @returns Nothing.
   */
  private takeName(nickname: string): void {

    // An older connection can still have it.
    if (this.server.behavior.takenName === nickname) {

      // Refuse it.
      this.say(`433 * ${nickname} :Nickname is already in use`);
    } else {

      // Everybody hears about it.
      this.rename(nickname);
    }
  }

  /**
   * Changes the nickname.
   *
   * @param nickname The new name.
   * @returns Nothing.
   */
  private rename(nickname: string): void {

    // Before the welcome, the server says nothing.
    if (this.isWelcome) {

      // The old name stands in front.
      this.socket.write(`:${this.nickname}!user@home NICK :${nickname}${LINE_END}`);
    }

    // Remember it.
    this.nickname = nickname;
  }

  /**
   * Does what the service for names does.
   *
   * @param word The wish.
   * @param nickname The name.
   * @returns Nothing.
   */
  private serveName(word: string, nickname: string): void {

    // Each service knows other words.
    if (word === this.server.behavior.takingWord) {

      // The older connection is gone.
      this.server.behavior.takenName = NO_TEXT;

      // This word does nothing else.
      if (word !== WORD_WITHOUT_NAME) {

        // The others give the name too.
        this.rename(nickname);
      }
    }
  }

  /**
   * Answers for the program that holds the older connection.
   *
   * @returns Nothing.
   */
  private answerForHolder(): void {

    // A dead connection says nothing.
    if (this.server.behavior.isHolderAlive) {

      // The server stamps the line with the account.
      this.socket.write(`@account=${this.server.behavior.takenName} :${this.server.behavior.takenName}!user@office NOTICE ${this.nickname} :chatten-alive!${LINE_END}`);
    }
  }

  /**
   * Creates an account.
   *
   * @param accountName The name.
   * @returns Nothing.
   */
  private register(accountName: string): void {

    // Nobody gets a name twice.
    if (this.server.accountNames.has(accountName)) {

      // Refuse it in the way of the standard.
      this.say(`FAIL REGISTER ACCOUNT_EXISTS ${accountName} :This name exists already`);

      // Nothing has changed.
      return;
    }

    // Create it.
    this.server.accountNames.add(accountName);

    // The answer can get lost.
    if (this.server.behavior.isRegistrationLost) {

      // Hang up before the answer.
      this.socket.destroy();
    } else {

      // Confirm it.
      this.say(`REGISTER SUCCESS ${accountName} :Account created`);

      // The person is signed on with it.
      this.confirmAccount();
    }
  }

  /**
   * Checks a password. Every password is right, unless the server refuses everybody.
   *
   * @param credentials The method, or the credentials.
   * @returns Nothing.
   */
  private authenticate(credentials: string): void {

    // The method comes first.
    if (credentials === "PLAIN") {

      // Ask for the credentials.
      this.socket.write(`AUTHENTICATE +${LINE_END}`);
    } else if (this.server.behavior.isPasswordRefused) {

      // A service that is away answers in the same way.
      this.say(`904 ${this.nickname} :SASL authentication failed`);
    } else {

      // Everything is right.
      this.confirmAccount();
    }
  }

  /**
   * Confirms that the account belongs to the visitor.
   *
   * @returns Nothing.
   */
  private confirmAccount(): void {

    // Name the account.
    this.say(`900 ${this.nickname} * ${this.nickname} :You are now signed on`);

    // End the check.
    this.say(`903 ${this.nickname} :Good`);
  }

  /**
   * Finishes the sign-on.
   *
   * @returns Nothing.
   */
  private welcome(): void {

    // Later changes of the name are told.
    this.isWelcome = true;

    // Confirm the nickname.
    this.say(`001 ${this.nickname} :Welcome`);

    // Tell the limits.
    this.say(`005 ${this.nickname} MONITOR=100 :are supported by this server`);

    // Clients wait for this line.
    this.say(`376 ${this.nickname} :End of the message of the day`);
  }

  /**
   * Sends one line.
   *
   * @param text The line without the name of the server.
   * @returns Nothing.
   */
  private say(text: string): void {

    // The name stands in front.
    this.socket.write(`:stubborn ${text}${LINE_END}`);
  }
}

/**
 * Starts a stubborn server.
 *
 * @returns A promise of the server.
 */
export function startStubbornServer(): Promise<StubbornServer> {

  // At first, everything works.
  const behavior: StubbornBehavior = { takenName: NO_TEXT, isHolderAlive: false, takingWord: NO_TEXT, isPasswordRefused: false, isServiceMissing: false, isRegistrationLost: false, farewellText: NO_TEXT, readingPause: NO_PAUSE };

  // All visitors share this.
  const sharedParts = { behavior, accountNames: new Set<string>(), receivedLines: [] };

  // Remember who is here.
  const sockets = new Set<Socket>();

  // Hangs up on everybody.
  const hangUp = (): void => sockets.forEach((socket) => socket.destroy());

  // Receive everybody.
  const listener = createServer((socket) => {

    // Remember the connection as long as it lasts.
    sockets.add(socket);

    // Forget it afterwards.
    socket.on("close", () => sockets.delete(socket));

    // Answer the visitor.
    new Visitor(socket, sharedParts);
  });

  // The system reports the port later.
  return new Promise((resolve) => {

    // Only this computer can connect.
    listener.listen(ANY_PORT, LOCAL_HOST, () =>
      resolve({
        ...sharedParts,
        port: (listener.address() as AddressInfo).port,
        hangUp,
        close: () => {

          // Nobody comes any more.
          listener.close();

          // Nobody stays.
          hangUp();
        },
      }));
  });
}
