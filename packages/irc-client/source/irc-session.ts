/**
 * Signs on to an IRC server and stays there.
 *
 * The server is the doorman of Chatten. It checks the password (SASL), it stamps every message with the
 * account of its sender (account-tag), and it tells when buddies come and go (MONITOR).
 */

// Lines, names and the shared tools.
import { createProblem, cutIntoPieces, NO_PROBLEM, normalizeScreenName, type Problem } from "@chatten/foundation";
import { convertTextToBytes, readElement } from "@incordex/primitives";
import type { ConnectionRhythm } from "./connection-rhythm.ts";
import { addCapabilities, CAPABILITY_QUESTION, CONTINUATION_MARK, hasRequiredCapabilities, listWantedCapabilities, MISSING_ABILITIES } from "./capabilities.ts";
import { type EndReason, readFarewell } from "./connection-end.ts";
import { formatIrcLine, type IrcLine, parseIrcLine } from "./irc-line.ts";
import { type IrcServerAddress, type LineConnection, openLineConnection } from "./line-connection.ts";
import { LineQueue, type LineUrgency, type WaitingUrgency } from "./line-queue.ts";
import { ALIVE_ANSWER, ALIVE_QUESTION, createSpareName, NameRecovery } from "./name-recovery.ts";
import { PresenceWatcher } from "./presence-watcher.ts";

/** Lets new people create a screen name. */
const REGISTRATION_CAPABILITY = "draft/account-registration";

/** Tells whether somebody stays online without a connection. */
const PERSISTENCE_CAPABILITY = "draft/persistence";

/** The answer when it is so. */
const PERSISTENCE_ON = "ON";

/** Tells the server that a registration has no mail address. */
const NO_MAIL_ADDRESS = "*";

/** The method that sends the name and the password over the encrypted connection. */
const PLAIN_METHOD = "PLAIN";

/** Separates the fields of the plain method. */
const FIELD_SEPARATOR = "\0";

/** The server accepts credentials in pieces of this length. */
const CREDENTIALS_PIECE_LENGTH = 400;

/** The credentials end with this mark when the last piece is full. */
const EMPTY_CREDENTIALS_PIECE = "+";

/** The command that creates an account. */
const REGISTRATION_COMMAND = "REGISTER";

/** The server says so when somebody has the name already. */
const EXISTING_ACCOUNT_CODE = "ACCOUNT_EXISTS";

/** The longest time that signing on may take. */
const SIGN_ON_LIMIT_IN_MILLISECONDS = 30_000;

/** The start of a list. */
const FIRST_POSITION = 0;

/** The second parameter of a line. */
const SECOND_POSITION = 1;

/** The parameter with the names that do not fit on the list of the server. */
const REFUSED_NAMES_POSITION = 2;

/** The last parameter of a line. */
const LAST_POSITION = -1;

/** Nothing to report. */
const NO_TEXT = "";

/** Another computer of the same person has the name. */
const SIGNED_ON_ELSEWHERE = createProblem("You are signed on at another computer.", "retry");

/** Asks for a sign of life. */
const QUESTION_LINE = "PING chatten";

/** A nickname that cannot exist, used when a line lacks one. */
const NOBODY = "";

/** Who signs on where. */
export interface SignOnRequest {

  /** The IRC server. */
  readonly server: IrcServerAddress;

  /** The screen name. */
  readonly screenName: string;

  /** The password. */
  readonly password: string;

  /** Whether the screen name should be created first. */
  readonly isRegistration: boolean;

  /** Whether an earlier attempt can have created the name already. Then the password decides. */
  readonly canNameExist: boolean;

  /** Whether the person wants it now. Then another computer of the same person loses the name. */
  readonly isByHand: boolean;

  /** Whether the password has worked before in this visit. Then a refusal is a problem of the server. */
  readonly hasWorked: boolean;
}

/** Receives what happens on the server. */
export interface IrcSessionHandler {

  /** Somebody answers at the address. */
  readonly handleReached: () => void;

  /** The server has confirmed the screen name. */
  readonly handleSignedOn: () => void;

  /** The session is over, with a problem for people and a reason for the program. */
  readonly handleSignedOff: (problem: Problem, reason: EndReason) => void;

  /** Somebody sent a notice, and the server confirms that the account belongs to the sender. The name is spelled as the sender likes it. */
  readonly handleNotice: (senderName: string, text: string) => void;

  /** Somebody came online or went offline. */
  readonly handlePresence: (screenName: string, isOnline: boolean) => void;

  /** Whether the server shows the person as online even without a connection. Only some servers tell it. */
  readonly handlePersistence: (isPersistent: boolean) => void;

  /** The server is late with an answer, or it has answered after all. */
  readonly handleSteadiness: (isSteady: boolean) => void;

  /** The server is so late that another connection is worth a try. */
  readonly handleSilence: () => void;
}

/** Where a session stands. */
type SessionStage = "connecting" | "recovering" | "signed-on" | "finished";

/**
 * Takes the nicknames out of a list of sources.
 *
 * @param sourcesText Sources, separated by commas.
 * @returns The nicknames.
 */
function parseNicknames(sourcesText: string): readonly string[] {

  // The nickname stands in front of the exclamation mark.
  return sourcesText.split(",").map((sourceText) => readElement(sourceText.split("!"), FIRST_POSITION));
}

/** One stay on an IRC server. */
export class IrcSession {

  /** Who signs on where. */
  private readonly request: SignOnRequest;

  /** Receives what happens. */
  private readonly handler: IrcSessionHandler;

  /** The connection to the server. */
  private readonly connection: LineConnection;

  /** What the server can do. */
  private readonly capabilities = new Set<string>();

  /** Lets lines wait until the server can take them. Signing on does without it. */
  private readonly lineQueue = new LineQueue(
    (lineText) => this.connection.sendLine(lineText),
    () => this.watchSilence(this.rhythm.silentAfter),
  );

  /** Knows whose presence matters. */
  private readonly presenceWatcher = new PresenceWatcher(
    (lineText) => this.lineQueue.send(lineText, "question"),
    (screenName, isOnline) => this.handler.handlePresence(screenName, isOnline),
  );

  /** The durations. */
  private readonly rhythm: ConnectionRhythm;

  /** The timers that run while the server owes an answer. */
  private readonly silenceTimers = new Set<NodeJS.Timeout>();

  /** Whether the server is late. */
  private isLate = false;

  /** The timers that end with the session. */
  private readonly timers = new Set<NodeJS.Timeout>();

  /** Where the session stands. */
  private stage: SessionStage = "connecting";

  /** Whether anybody has answered at the address. */
  private isReached = false;

  /** The name that the server knows at the moment. */
  private nickname: string;

  /** What to say when the name stays with somebody else. Every refusal sets it. */
  private nameProblem = NO_PROBLEM;

  /** Takes the name back, if the server does not give it out at once. */
  private readonly nameRecovery: NameRecovery;

  /** Whether the server has confirmed the password. */
  private isAuthenticated = false;

  /**
   * Starts to sign on.
   *
   * @param request Who signs on where.
   * @param handler Receives what happens.
   * @param rhythm The durations.
   */
  constructor(request: SignOnRequest, handler: IrcSessionHandler, rhythm: ConnectionRhythm) {

    // Keep the credentials for the handshake.
    this.request = request;

    // Keep the receiver.
    this.handler = handler;

    // Most of the time, the server gives out the wanted name.
    this.nickname = request.screenName;

    // It only starts when the server refuses the name.
    this.nameRecovery = new NameRecovery(request.screenName, !request.isByHand, rhythm.recoveryPause, (lineText) => this.connection.sendLine(lineText), {
      handleRecovered: () => this.reportSignOn(),
      handleFailed: (isOtherComputerAlive) => this.finish(isOtherComputerAlive ? SIGNED_ON_ELSEWHERE : this.nameProblem, isOtherComputerAlive ? "elsewhere" : "name"),
    });

    // Keep the durations.
    this.rhythm = rhythm;

    // Connect, and start with the question what the server can do.
    this.connection = openLineConnection(request.server, {
      handleOpen: () => this.connection.sendLine(CAPABILITY_QUESTION),
      handleLine: (lineText) => this.processLine(parseIrcLine(lineText)),
      handleReached: () => this.noteReached(),
      handleClose: (problem) => this.finish(problem, this.isReached ? "broken" : "unreachable"),
    });

    // Do not wait forever.
    this.timers.add(setTimeout(() => this.checkSignOnLimit(), SIGN_ON_LIMIT_IN_MILLISECONDS));

    // Notice a lost connection.
    this.timers.add(setInterval(() => this.runHeartbeat(), rhythm.heartbeatPause));
  }

  /**
   * Notes that somebody answers at the address.
   *
   * @returns Nothing.
   */
  private noteReached(): void {

    // An end after this is something else than a wrong address.
    this.isReached = true;

    // The server counts this connection.
    this.handler.handleReached();
  }

  /**
   * Leaves the server.
   *
   * @returns Nothing.
   */
  signOff(): void {

    // Say goodbye.
    this.connection.sendLine(formatIrcLine("QUIT", [], "Signed off"));

    // End the session on this side.
    this.finish(createProblem("Signed off."), "wanted");
  }

  /**
   * Sends a notice.
   *
   * @param receiverName The screen name of the receiver.
   * @param text The text, which must fit into one line.
   * @param urgency How urgent it is.
   * @returns Nothing.
   */
  sendNotice(receiverName: string, text: string, urgency: LineUrgency): void {

    // Notices never cause automatic answers.
    this.lineQueue.send(formatIrcLine("NOTICE", [receiverName], text), urgency);
  }

  /**
   * Forgets lines that have not left yet.
   *
   * @param urgency Which kind of lines.
   * @returns Nothing.
   */
  dropLines(urgency: WaitingUrgency): void {

    // Something newer replaces them.
    this.lineQueue.drop(urgency);
  }

  /**
   * Tells people with other IRC programs whether somebody is at the computer.
   *
   * @param awayText The away message, or an empty text after coming back.
   * @returns Nothing.
   */
  announceAway(awayText: string): void {

    // The command without a text means that the person is back.
    this.lineQueue.send(awayText === NO_TEXT ? "AWAY" : formatIrcLine("AWAY", [], awayText), "status");
  }

  /**
   * Starts to watch people.
   *
   * @param screenNames The screen names.
   * @returns Nothing.
   */
  watchPeople(screenNames: readonly string[]): void {

    // It depends on the server how this works.
    this.presenceWatcher.watch(screenNames);
  }

  /**
   * Asks for a sign of life at once, because the connection is probably dead.
   *
   * @returns Nothing.
   */
  probe(): void {

    // An older question can have died with the connection, so this one is asked in any case.
    this.connection.sendLine(QUESTION_LINE);

    // Do not wait long for the answer.
    this.watchSilence(this.rhythm.quickSilentAfter);
  }

  /**
   * Keeps the connection busy, and notices when it is dead.
   *
   * @returns Nothing.
   */
  private runHeartbeat(): void {

    // Signing on has a limit of its own.
    if (this.stage === "signed-on") {

      // Ask, unless the server owes an answer already.
      this.lineQueue.ask();

      // The answer to an older question is watched again.
      this.watchSilence(this.rhythm.silentAfter);

      // Some people have to be asked for again and again.
      this.presenceWatcher.askAgain();
    }
  }

  /**
   * Watches how long the server needs for an answer.
   *
   * @param silentAfter When another connection is worth a try.
   * @returns Nothing.
   */
  private watchSilence(silentAfter: number): void {

    // A longer patience must not replace a shorter one.
    if (this.silenceTimers.size === FIRST_POSITION || silentAfter < this.rhythm.silentAfter) {

      // Start again.
      this.clearSilenceTimers();

      // Slow servers need time for each line.
      const patience = this.lineQueue.unreadLineCount * this.rhythm.patiencePerLine;

      // First, the person should know.
      this.silenceTimers.add(setTimeout(() => this.noteLate(), Math.min(this.rhythm.unsteadyAfter, silentAfter) + patience));

      // Then, another connection is worth a try.
      this.silenceTimers.add(setTimeout(() => this.handler.handleSilence(), silentAfter + patience));

      // At last, this connection is given up.
      this.silenceTimers.add(setTimeout(() => this.finish(createProblem("The server does not answer any more.", "retry"), "broken"), this.rhythm.lostAfter + patience));
    }
  }

  /**
   * Notes that the server is late.
   *
   * @returns Nothing.
   */
  private noteLate(): void {

    // The next line ends this.
    this.isLate = true;

    // Tell the program.
    this.handler.handleSteadiness(false);
  }

  /**
   * Notes that the server is there.
   *
   * @returns Nothing.
   */
  private endSilence(): void {

    // Nobody waits any more.
    this.clearSilenceTimers();

    // Most of the time, the server was never late.
    if (this.isLate) {

      // Everything is good again.
      this.isLate = false;

      // Tell the program.
      this.handler.handleSteadiness(true);
    }
  }

  /**
   * Stops the timers that wait for an answer.
   *
   * @returns Nothing.
   */
  private clearSilenceTimers(): void {

    // Stop and forget each one.
    this.silenceTimers.forEach((timer) => {

      // The set can change meanwhile.
      this.silenceTimers.delete(timer);

      // Stop it.
      clearTimeout(timer);
    });
  }

  /**
   * Processes one line.
   *
   * @param line The line.
   * @returns Nothing.
   */
  private processLine(line: IrcLine): void {

    // Every line shows that the server is still there.
    this.endSilence();

    // The rest of the parameters often holds a text for people.
    const lastParameter = line.parameters.at(LAST_POSITION) ?? NO_TEXT;

    // Each command has its own meaning.
    switch (line.command) {
      case "PING":
        this.connection.sendLine(formatIrcLine("PONG", [], lastParameter));
        break;
      case "PONG":
        this.lineQueue.noteAnswer();
        break;
      case "CAP":
        this.processCapabilities(line.parameters.slice(SECOND_POSITION), lastParameter);
        break;
      case "AUTHENTICATE":
        this.sendCredentials();
        break;
      case "REGISTER":
        this.processRegistration(line.parameters.at(FIRST_POSITION) ?? NO_TEXT, lastParameter);
        break;
      case "FAIL":
        this.processFailure(line.parameters, lastParameter);
        break;
      case "900":
        this.isAuthenticated = true;
        break;
      case "903":
      case "907":
        this.finishNegotiation();
        break;
      case "902":
      case "904":
      case "905":
      case "906":
        this.refuse(createProblem("The screen name or the password is wrong."), "refused");
        break;
      case "432":
      case "433":
      case "436":
      case "437":
        this.processNameRefusal(createProblem("The server does not give out this screen name: {explanation}", "none", { explanation: lastParameter }));
        break;
      case "464":
        this.refuse(createProblem(lastParameter), "refused");
        break;
      case "465":
        this.finish(createProblem(lastParameter, "retry"), "busy");
        break;
      case "ERROR":
        this.finish(createProblem(lastParameter, "retry"), readFarewell(lastParameter));
        break;
      case "001":
        this.checkAssignedName(line.parameters.at(FIRST_POSITION) ?? NOBODY);
        break;
      case "005":
        this.presenceWatcher.readFeatures(line.parameters);
        break;
      case "376":
      case "422":
        this.completeSignOn();
        break;
      case "730":
        this.presenceWatcher.processReport(parseNicknames(lastParameter), true);
        break;
      case "731":
        this.presenceWatcher.processReport(parseNicknames(lastParameter), false);
        break;
      case "303":
        this.presenceWatcher.processAnswer(lastParameter);
        break;
      case "734":
        this.presenceWatcher.processFullList(line.parameters.at(REFUSED_NAMES_POSITION) ?? NO_TEXT);
        break;
      case "NICK":
        this.processNewName(line.sender, lastParameter);
        break;
      case "NOTICE":
        this.processNotice(line, lastParameter);
        break;
      case "PERSISTENCE":
        this.processPersistence(lastParameter);
        break;
      default:
        break;
    }
  }

  /**
   * Processes the refusal of a command.
   *
   * @param parameters The command, a word for programs, and more.
   * @param explanation A sentence for people.
   * @returns Nothing.
   */
  private processFailure(parameters: readonly string[], explanation: string): void {

    // The own earlier attempt can have made the name. Then the password proves it.
    if (this.request.canNameExist && parameters.at(FIRST_POSITION) === REGISTRATION_COMMAND && parameters.at(SECOND_POSITION) === EXISTING_ACCOUNT_CODE) {

      // Sign on with it.
      this.continueAfterRegistration();
    } else {

      // Explain the problem.
      this.refuse(createProblem(explanation), "refused");
    }
  }

  /**
   * Processes the negotiation of capabilities.
   *
   * @param parameters The parameters after the nickname.
   * @param capabilitiesText The listed capabilities.
   * @returns Nothing.
   */
  private processCapabilities(parameters: readonly string[], capabilitiesText: string): void {

    // The first parameter names the step.
    const step = parameters.at(FIRST_POSITION) ?? NO_TEXT;

    // The server lists what it can do, sometimes in several lines.
    if (step === "LS") {

      // Remember this part.
      addCapabilities(capabilitiesText, this.capabilities);

      // Go on after the last part.
      if (parameters.at(SECOND_POSITION) !== CONTINUATION_MARK) {

        // Ask for what Chatten needs.
        this.requestCapabilities();
      }
    }

    // The server agrees.
    if (step === "ACK") {

      // Introduce the person and prove the name.
      this.introduce();
    }

    // The server disagrees.
    if (step === "NAK") {

      // Without these abilities, there is no sign-on.
      this.refuseServer();
    }
  }

  /**
   * Asks for the needed capabilities.
   *
   * @returns Nothing.
   */
  private requestCapabilities(): void {

    // A server without accounts cannot be a doorman.
    if (!hasRequiredCapabilities(this.capabilities)) {

      // Explain the problem.
      this.refuseServer();
    } else if (this.request.isRegistration && !this.capabilities.has(REGISTRATION_CAPABILITY)) {

      // Some servers create accounts only in other ways.
      this.refuse(createProblem("This server does not create screen names inside of Chatten. Register on the website of the server first.", "servers"), "unfit");
    } else {

      // Ask for everything at once.
      this.connection.sendLine(formatIrcLine("CAP", ["REQ"], listWantedCapabilities(this.request.isRegistration ? [REGISTRATION_CAPABILITY] : []).join(" ")));
    }
  }

  /**
   * Sends the name, and starts to prove it.
   *
   * @returns Nothing.
   */
  private introduce(): void {

    // The nickname is the screen name.
    this.connection.sendLine(`NICK ${this.request.screenName}`);

    // The server also wants a user name.
    this.connection.sendLine(formatIrcLine("USER", [this.request.screenName, "0", "*"], "Chatten"));

    // A new screen name has to be created first.
    this.connection.sendLine(this.request.isRegistration ? formatIrcLine("REGISTER", [this.request.screenName, NO_MAIL_ADDRESS], this.request.password) : `AUTHENTICATE ${PLAIN_METHOD}`);
  }

  /**
   * Continues after a registration.
   *
   * @param outcome What the server says.
   * @param explanation A text for people.
   * @returns Nothing.
   */
  private processRegistration(outcome: string, explanation: string): void {

    // The screen name exists now.
    if (outcome === "SUCCESS") {

      // Some servers sign new people on at once, and the others need the password again.
      this.continueAfterRegistration();
    } else {

      // Some servers want to confirm a mail address.
      this.refuse(createProblem(explanation), "refused");
    }
  }

  /**
   * Signs on with a new screen name.
   *
   * @returns Nothing.
   */
  private continueAfterRegistration(): void {

    // The server may have confirmed the account already.
    if (this.isAuthenticated) {

      // Nothing is left to prove.
      this.finishNegotiation();
    } else {

      // Prove the name with the new password.
      this.connection.sendLine(`AUTHENTICATE ${PLAIN_METHOD}`);
    }
  }

  /**
   * Sends the name and the password.
   *
   * @returns Nothing.
   */
  private sendCredentials(): void {

    // The first field would allow to act for somebody else, and stays empty.
    const credentials = Buffer.from(convertTextToBytes([NO_TEXT, this.request.screenName, this.request.password].join(FIELD_SEPARATOR))).toString("base64");

    // Send the pieces in order.
    this.sendCredentialPieces(cutIntoPieces(Array.from(credentials), CREDENTIALS_PIECE_LENGTH));

    // A full last piece needs an empty one behind it.
    if (credentials.length % CREDENTIALS_PIECE_LENGTH === FIRST_POSITION) {

      // Mark the end.
      this.connection.sendLine(`AUTHENTICATE ${EMPTY_CREDENTIALS_PIECE}`);
    }
  }

  /**
   * Sends the pieces of the credentials.
   *
   * @param pieces The pieces as lists of characters.
   * @returns Nothing.
   */
  private sendCredentialPieces(pieces: readonly (readonly string[])[]): void {

    // Each piece has a line of its own.
    pieces.forEach((piece) => this.connection.sendLine(`AUTHENTICATE ${piece.join(NO_TEXT)}`));
  }

  /**
   * Ends the negotiation, after which the server welcomes the person.
   *
   * @returns Nothing.
   */
  private finishNegotiation(): void {

    // The server has checked the password.
    this.isAuthenticated = true;

    // Go on with the normal sign-on.
    this.connection.sendLine("CAP END");
  }

  /**
   * Checks that the server gave out the wanted name.
   *
   * @param assignedName The nickname in the welcome.
   * @returns Nothing.
   */
  private checkAssignedName(assignedName: string): void {

    // Buddies would not recognize another name.
    if (normalizeScreenName(assignedName) !== normalizeScreenName(this.nickname)) {

      // Remember it, because the service can still give out the right one.
      this.nickname = assignedName;

      // Explain the problem if it does not.
      this.nameProblem = createProblem("The server gave out the name {name} instead.", "none", { name: assignedName });
    }
  }

  /**
   * Goes on under another name for a moment, because the server refuses the own one.
   *
   * @param problem What to tell the person if the name does not come back.
   * @returns Nothing.
   */
  private processNameRefusal(problem: Problem): void {

    // A new name that somebody has already belongs to somebody else. A second refusal means that the server wants no name at all.
    if ((this.request.isRegistration && !this.request.canNameExist) || this.nickname !== this.request.screenName) {

      // During the recovery, a refusal is only one more step.
      this.refuse(problem, "name");
    } else if (this.stage === "connecting") {

      // The password can still prove who the person is.
      this.nameProblem = problem;

      // Take another name.
      this.nickname = createSpareName(this.request.screenName);

      // Go on with the sign-on.
      this.connection.sendLine(`NICK ${this.nickname}`);
    }
  }

  /**
   * Processes a change of a name.
   *
   * @param oldName Who had another name before.
   * @param newName The new name.
   * @returns Nothing.
   */
  private processNewName(oldName: string, newName: string): void {

    // Everybody in sight is reported.
    if (normalizeScreenName(oldName) === normalizeScreenName(this.nickname)) {

      // This is the own name now.
      this.nickname = newName;

      // Each stage has its own reaction.
      if (this.stage === "recovering") {

        // It can be the right one.
        this.nameRecovery.processNewName(newName);
      } else if (this.stage === "signed-on" && normalizeScreenName(newName) !== normalizeScreenName(this.request.screenName)) {

        // A service or another computer has taken the name away. The next connection asks who has it.
        this.finish(createProblem("The server took the screen name away.", "retry"), "broken");
      }
    }
  }

  /**
   * Reports the successful sign-on once.
   *
   * @returns Nothing.
   */
  private completeSignOn(): void {

    // The message of the day can be repeated later.
    if (this.stage === "connecting" && this.isAuthenticated) {

      // Another name is only good for asking.
      if (normalizeScreenName(this.nickname) === normalizeScreenName(this.request.screenName)) {

        // Everything is done.
        this.reportSignOn();
      } else {

        // The program does not hear about the other name.
        this.stage = "recovering";

        // Ask for the right one.
        this.nameRecovery.start();
      }
    }
  }

  /**
   * Reports that the person is online under the own name.
   *
   * @returns Nothing.
   */
  private reportSignOn(): void {

    // Lines go through now.
    this.stage = "signed-on";

    // Tell the program.
    this.handler.handleSignedOn();

    // Some servers show people as online even without a connection.
    if (this.capabilities.has(PERSISTENCE_CAPABILITY)) {

      // Ask whether this happens here.
      this.lineQueue.send("PERSISTENCE GET", "status");
    }
  }

  /**
   * Processes whether the server shows the person as online for ever.
   *
   * @param effect The present effect of all settings.
   * @returns Nothing.
   */
  private processPersistence(effect: string): void {

    // The word before it is only the wish of the person.
    this.handler.handlePersistence(effect === PERSISTENCE_ON);
  }

  /**
   * Passes a notice on when its sender is certain.
   *
   * @param line The line.
   * @param text The text.
   * @returns Nothing.
   */
  private processNotice(line: IrcLine, text: string): void {

    // The server stamps the line with the account of the sender.
    const accountName = line.tags.get("account") ?? NOBODY;

    // Another connection of the same person has a question or an answer.
    if (normalizeScreenName(accountName) === normalizeScreenName(this.request.screenName)) {

      // These words never come from anybody else.
      this.processOwnNotice(line.sender, text);
    }

    // Somebody who only borrows a nickname has another account, or none.
    if (accountName !== NOBODY && normalizeScreenName(accountName) === normalizeScreenName(line.sender)) {

      // The sender is who they claim to be.
      this.handler.handleNotice(line.sender, text);
    }
  }

  /**
   * Processes a notice from another connection of the same person.
   *
   * @param senderName The name of the other connection.
   * @param text The text.
   * @returns Nothing.
   */
  private processOwnNotice(senderName: string, text: string): void {

    // Another computer wants the name.
    if (text === ALIVE_QUESTION && this.stage === "signed-on") {

      // This one is still in use.
      this.lineQueue.send(formatIrcLine("NOTICE", [senderName], ALIVE_ANSWER), "status");
    }

    // The other computer is really there.
    if (text === ALIVE_ANSWER && this.stage === "recovering") {

      // Leave it alone.
      this.nameRecovery.processAnswer();
    }
  }

  /**
   * Gives up when signing on takes too long.
   *
   * @returns Nothing.
   */
  private checkSignOnLimit(): void {

    // A finished sign-on needs no limit.
    if (this.stage === "connecting") {

      // Explain the problem.
      this.finish(createProblem("The server takes too long to answer.", "retry"), "broken");
    }
  }

  /**
   * Refuses a server that cannot prove who somebody is.
   *
   * @returns Nothing.
   */
  private refuseServer(): void {

    // Name what is missing.
    this.refuse(MISSING_ABILITIES, "unfit");
  }

  /**
   * Ends the session because the server does not let the person in.
   *
   * @param problem The problem for people.
   * @param reason The reason for the program.
   * @returns Nothing.
   */
  private refuse(problem: Problem, reason: EndReason): void {

    // Later problems, such as an unknown command, do not end the stay.
    if (this.stage === "connecting") {

      // Trying again would fail again.
      this.finish(problem, reason);
    }
  }

  /**
   * Ends the session once.
   *
   * @param problem The problem for people.
   * @param reason The reason for the program.
   * @returns Nothing.
   */
  private finish(problem: Problem, reason: EndReason): void {

    // Several problems can arrive together, and only the first counts.
    if (this.stage !== "finished") {

      // Nothing else is reported after this.
      this.stage = "finished";

      // Stop the timers.
      this.clearTimers();

      // Nobody waits for an answer any more.
      this.clearSilenceTimers();

      // Nobody needs the name any more.
      this.nameRecovery.stop();

      // Hang up.
      this.connection.close();

      // Tell the program.
      this.handler.handleSignedOff(problem, reason);
    }
  }

  /**
   * Stops all timers.
   *
   * @returns Nothing.
   */
  private clearTimers(): void {

    // The native function stops both kinds of timers.
    this.timers.forEach((timer) => clearInterval(timer));
  }
}
