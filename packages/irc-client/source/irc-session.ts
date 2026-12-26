/**
 * Signs on to an IRC server and stays there.
 *
 * The server is the doorman of Chatten. It checks the password (SASL), it stamps every message with the
 * account of its sender (account-tag), and it tells when buddies come and go (MONITOR).
 */

// Lines, names and the shared tools.
import { cutIntoPieces } from "@chatten/foundation";
import { convertTextToBytes, readElement } from "@incordex/primitives";
import { formatIrcLine, type IrcLine, parseIrcLine } from "./irc-line.ts";
import { type IrcServerAddress, type LineConnection, openLineConnection } from "./line-connection.ts";
import { normalizeScreenName } from "@chatten/foundation";

/** What the server must be able to do. Without these, nobody could be sure who writes. */
const REQUIRED_CAPABILITIES: readonly string[] = ["sasl", "account-tag"];

/** Lets new people create a screen name. */
const REGISTRATION_CAPABILITY = "draft/account-registration";

/** The version of capability negotiation. */
const CAPABILITY_VERSION = "302";

/** Marks a list of capabilities that goes on in the next line. */
const CONTINUATION_MARK = "*";

/** Tells the server that a registration has no mail address. */
const NO_MAIL_ADDRESS = "*";

/** Separates the name of a capability from its value. */
const CAPABILITY_VALUE_SEPARATOR = "=";

/** The method that sends the name and the password over the encrypted connection. */
const PLAIN_METHOD = "PLAIN";

/** Separates the fields of the plain method. */
const FIELD_SEPARATOR = "\0";

/** The server accepts credentials in pieces of this length. */
const CREDENTIALS_PIECE_LENGTH = 400;

/** The credentials end with this mark when the last piece is full. */
const EMPTY_CREDENTIALS_PIECE = "+";

/** Announces support for watching nicknames. */
const MONITOR_FEATURE = "MONITOR";

/** The most nicknames in one line. */
const NICKNAMES_PER_LINE = 15;

/** How often the program shows that it is still there, and asks who is online on old servers. */
const HEARTBEAT_IN_MILLISECONDS = 30_000;

/** After so many silent heartbeats the connection counts as lost. */
const MAXIMUM_SILENT_HEARTBEATS = 3;

/** The longest time that signing on may take. */
const SIGN_ON_LIMIT_IN_MILLISECONDS = 30_000;

/** The start of a list. */
const FIRST_POSITION = 0;

/** The second parameter of a line. */
const SECOND_POSITION = 1;

/** The last parameter of a line. */
const LAST_POSITION = -1;

/** Nothing to report. */
const NO_TEXT = "";

/** The number of silent heartbeats right after a line has arrived. */
const NO_HEARTBEATS = 0;

/** One more. */
const ONE_STEP = 1;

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
}

/** Receives what happens on the server. */
export interface IrcSessionHandler {

  /** The server has confirmed the screen name. */
  readonly handleSignedOn: () => void;

  /** The session is over, with a reason for people. A refusal means that trying again makes no sense. */
  readonly handleSignedOff: (reason: string, isRefusal: boolean) => void;

  /** Somebody sent a notice, and the server confirms that the account belongs to the sender. The name is spelled as the sender likes it. */
  readonly handleNotice: (senderName: string, text: string) => void;

  /** Somebody came online or went offline. */
  readonly handlePresence: (screenName: string, isOnline: boolean) => void;
}

/** Where a session stands. */
type SessionStage = "connecting" | "signed-on" | "finished";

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

  /** The names that are watched, in the form for comparisons. */
  private readonly watchedNames = new Set<string>();

  /** The timers that end with the session. */
  private readonly timers = new Set<NodeJS.Timeout>();

  /** Where the session stands. */
  private stage: SessionStage = "connecting";

  /** Whether the server has confirmed the password. */
  private isAuthenticated = false;

  /** Whether the server reports presence on its own. */
  private canMonitor = false;

  /** How many heartbeats have passed since the last line. */
  private silentHeartbeats = NO_HEARTBEATS;

  /**
   * Starts to sign on.
   *
   * @param request Who signs on where.
   * @param handler Receives what happens.
   */
  constructor(request: SignOnRequest, handler: IrcSessionHandler) {

    // Keep the credentials for the handshake.
    this.request = request;

    // Keep the receiver.
    this.handler = handler;

    // Connect, and start with the question what the server can do.
    this.connection = openLineConnection(request.server, {
      handleOpen: () => this.connection.sendLine(`CAP LS ${CAPABILITY_VERSION}`),
      handleLine: (lineText) => this.processLine(parseIrcLine(lineText)),
      handleClose: (reason) => this.finish(reason, false),
    });

    // Do not wait forever.
    this.timers.add(setTimeout(() => this.checkSignOnLimit(), SIGN_ON_LIMIT_IN_MILLISECONDS));

    // Notice a lost connection.
    this.timers.add(setInterval(() => this.runHeartbeat(), HEARTBEAT_IN_MILLISECONDS));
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
    this.finish("Signed off.", false);
  }

  /**
   * Sends a notice.
   *
   * @param receiverName The screen name of the receiver.
   * @param text The text, which must fit into one line.
   * @returns Nothing.
   */
  sendNotice(receiverName: string, text: string): void {

    // Notices never cause automatic answers.
    this.connection.sendLine(formatIrcLine("NOTICE", [receiverName], text));
  }

  /**
   * Tells people with other IRC programs whether somebody is at the computer.
   *
   * @param awayText The away message, or an empty text after coming back.
   * @returns Nothing.
   */
  announceAway(awayText: string): void {

    // The command without a text means that the person is back.
    this.connection.sendLine(awayText === NO_TEXT ? "AWAY" : formatIrcLine("AWAY", [], awayText));
  }

  /**
   * Starts to watch people.
   *
   * @param screenNames The screen names.
   * @returns Nothing.
   */
  watchPeople(screenNames: readonly string[]): void {

    // Remember the names for the questions to old servers.
    this.rememberNames(screenNames);

    // Ask in lines that are short enough.
    this.requestPresence(cutIntoPieces(screenNames, NICKNAMES_PER_LINE));
  }

  /**
   * Stops watching somebody.
   *
   * @param screenName The screen name.
   * @returns Nothing.
   */
  forgetPerson(screenName: string): void {

    // Old servers are no longer asked.
    this.watchedNames.delete(normalizeScreenName(screenName));

    // New servers have a list of their own.
    if (this.canMonitor) {

      // Take the name off the list.
      this.connection.sendLine(`MONITOR - ${screenName}`);
    }
  }

  /**
   * Remembers watched names.
   *
   * @param screenNames The screen names.
   * @returns Nothing.
   */
  private rememberNames(screenNames: readonly string[]): void {

    // A set ignores repeated names.
    screenNames.forEach((screenName) => this.watchedNames.add(normalizeScreenName(screenName)));
  }

  /**
   * Asks for the presence of people.
   *
   * @param namePieces The names, in pieces that fit into a line.
   * @returns Nothing.
   */
  private requestPresence(namePieces: readonly (readonly string[])[]): void {

    // New servers keep a list, and old servers answer once.
    namePieces.forEach((names) => this.connection.sendLine(this.canMonitor ? `MONITOR + ${names.join(",")}` : `ISON ${names.join(" ")}`));
  }

  /**
   * Processes one line.
   *
   * @param line The line.
   * @returns Nothing.
   */
  private processLine(line: IrcLine): void {

    // Every line shows that the server is still there.
    this.silentHeartbeats = NO_HEARTBEATS;

    // The rest of the parameters often holds a text for people.
    const lastParameter = line.parameters.at(LAST_POSITION) ?? NO_TEXT;

    // Each command has its own meaning.
    switch (line.command) {
      case "PING":
        this.connection.sendLine(formatIrcLine("PONG", [], lastParameter));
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
        this.refuse(lastParameter);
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
        this.refuse("The screen name or the password is wrong.");
        break;
      case "432":
      case "433":
      case "436":
        this.refuse(`The server does not give out this screen name: ${lastParameter}`);
        break;
      case "464":
      case "465":
      case "ERROR":
        this.finish(lastParameter, false);
        break;
      case "001":
        this.checkAssignedName(line.parameters.at(FIRST_POSITION) ?? NOBODY);
        break;
      case "005":
        this.canMonitor ||= line.parameters.join(" ").includes(MONITOR_FEATURE);
        break;
      case "376":
      case "422":
        this.completeSignOn();
        break;
      case "730":
        this.reportPresence(parseNicknames(lastParameter), true);
        break;
      case "731":
        this.reportPresence(parseNicknames(lastParameter), false);
        break;
      case "303":
        this.processOnlineList(lastParameter);
        break;
      case "NOTICE":
        this.processNotice(line, lastParameter);
        break;
      default:
        break;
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
      this.rememberCapabilities(capabilitiesText.split(" "));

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
   * Remembers capabilities.
   *
   * @param capabilityTexts The names, some with values.
   * @returns Nothing.
   */
  private rememberCapabilities(capabilityTexts: readonly string[]): void {

    // Only the names matter.
    capabilityTexts.forEach((capabilityText) => this.capabilities.add(readElement(capabilityText.split(CAPABILITY_VALUE_SEPARATOR), FIRST_POSITION)));
  }

  /**
   * Tells whether the server can do everything that Chatten needs.
   *
   * @returns True when nothing is missing.
   */
  private hasRequiredCapabilities(): boolean {

    // Every single one is needed.
    return REQUIRED_CAPABILITIES.every((capability) => this.capabilities.has(capability));
  }

  /**
   * Asks for the needed capabilities.
   *
   * @returns Nothing.
   */
  private requestCapabilities(): void {

    // A server without accounts cannot be a doorman.
    if (!this.hasRequiredCapabilities()) {

      // Explain the problem.
      this.refuseServer();
    } else if (this.request.isRegistration && !this.capabilities.has(REGISTRATION_CAPABILITY)) {

      // Some servers create accounts only in other ways.
      this.refuse("This server does not create screen names inside of Chatten. Register on the website of the server first.");
    } else {

      // Ask for everything at once.
      this.connection.sendLine(formatIrcLine("CAP", ["REQ"], [...REQUIRED_CAPABILITIES, ...(this.request.isRegistration ? [REGISTRATION_CAPABILITY] : [])].join(" ")));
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
      this.refuse(explanation);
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
    if (normalizeScreenName(assignedName) !== normalizeScreenName(this.request.screenName)) {

      // Explain the problem.
      this.refuse(`The server gave out the name ${assignedName} instead.`);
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

      // The person is online now.
      this.stage = "signed-on";

      // Tell the program.
      this.handler.handleSignedOn();
    }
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

    // Somebody who only borrows a nickname has another account, or none.
    if (accountName !== NOBODY && normalizeScreenName(accountName) === normalizeScreenName(line.sender)) {

      // The sender is who they claim to be.
      this.handler.handleNotice(line.sender, text);
    }
  }

  /**
   * Reports who came or went.
   *
   * @param screenNames The names.
   * @param isOnline Whether they came.
   * @returns Nothing.
   */
  private reportPresence(screenNames: readonly string[], isOnline: boolean): void {

    // Each person is reported alone.
    screenNames.forEach((screenName) => this.handler.handlePresence(normalizeScreenName(screenName), isOnline));
  }

  /**
   * Processes the answer of an old server.
   *
   * @param onlineText The names of everybody who is online.
   * @returns Nothing.
   */
  private processOnlineList(onlineText: string): void {

    // Everybody else is offline.
    const onlineNames = new Set(normalizeScreenName(onlineText).split(" "));

    // Compare the answer with the watched names.
    this.reportOnlineNames(onlineNames);
  }

  /**
   * Reports the presence of all watched people.
   *
   * @param onlineNames The names of everybody who is online.
   * @returns Nothing.
   */
  private reportOnlineNames(onlineNames: ReadonlySet<string>): void {

    // The receiver ignores what it already knows.
    this.watchedNames.forEach((watchedName) => this.handler.handlePresence(watchedName, onlineNames.has(watchedName)));
  }

  /**
   * Shows the server that the program is still there.
   *
   * @returns Nothing.
   */
  private runHeartbeat(): void {

    // Count until the next line arrives.
    this.silentHeartbeats += ONE_STEP;

    // A silent server is gone.
    if (this.silentHeartbeats > MAXIMUM_SILENT_HEARTBEATS) {

      // Treat it as a lost connection.
      this.finish("The server does not answer any more.", false);
    } else if (this.stage === "signed-on") {

      // Ask for a sign of life.
      this.connection.sendLine("PING chatten");

      // Old servers have to be asked who is online, and they answer one line at a time.
      this.pollPresence();
    }
  }

  /**
   * Asks an old server who is online.
   *
   * @returns Nothing.
   */
  private pollPresence(): void {

    // New servers report changes on their own.
    if (!this.canMonitor && this.watchedNames.size > FIRST_POSITION) {

      // One line has to hold all names, because the answer does not say what was asked.
      this.connection.sendLine(`ISON ${Array.from(this.watchedNames).join(" ")}`);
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
      this.finish("The server takes too long to answer.", false);
    }
  }

  /**
   * Refuses a server that cannot prove who somebody is.
   *
   * @returns Nothing.
   */
  private refuseServer(): void {

    // Name what is missing.
    this.refuse("This IRC server cannot confirm screen names. Chatten needs a server with accounts (SASL and account-tag).");
  }

  /**
   * Ends the session for a reason that will not go away.
   *
   * @param reason The reason for people.
   * @returns Nothing.
   */
  private refuse(reason: string): void {

    // Later problems, such as an unknown command, do not end the stay.
    if (this.stage === "connecting") {

      // Trying again would fail again.
      this.finish(reason, true);
    }
  }

  /**
   * Ends the session once.
   *
   * @param reason The reason for people.
   * @param isRefusal Whether trying again makes no sense.
   * @returns Nothing.
   */
  private finish(reason: string, isRefusal: boolean): void {

    // Several problems can arrive together, and only the first counts.
    if (this.stage !== "finished") {

      // Nothing else is reported after this.
      this.stage = "finished";

      // Stop the timers.
      this.clearTimers();

      // Hang up.
      this.connection.close();

      // Tell the program.
      this.handler.handleSignedOff(reason, isRefusal);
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
