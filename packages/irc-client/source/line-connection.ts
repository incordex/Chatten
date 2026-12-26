/**
 * A connection that carries lines of text.
 */

// The native network functions do the transport and the encryption.
import { createProblem, type Problem } from "@chatten/foundation";
import { connect as connectPlain, type Socket } from "node:net";
import { connect as connectEncrypted } from "node:tls";

/** Ends every line. */
const LINE_END = "\r\n";

/** Finds the end of a line, because some servers leave out the first character. */
const LINE_END_PATTERN = /\r?\n/u;

/** A server that sends more than this without a line break is not an IRC server. */
const MAXIMUM_LINE_LENGTH = 65_536;

/** The names of this computer. Only here an unencrypted connection is safe. */
const LOCAL_HOSTS: ReadonlySet<string> = new Set(["localhost", "127.0.0.1", "::1"]);

/** The first problem is the cause of all others. */
const FIRST_REASON = 0;

/** Nothing has arrived yet. */
const NO_TEXT = "";

/** Where an IRC server listens. */
export interface IrcServerAddress {

  /** The name of the computer. */
  readonly host: string;

  /** The port. */
  readonly port: number;
}

/** Receives what happens on a connection. */
export interface LineHandler {

  /** The connection is open. */
  readonly handleOpen: () => void;

  /** Somebody answers at the address. An encrypted connection is not ready yet. */
  readonly handleReached: () => void;

  /** A line has arrived. */
  readonly handleLine: (lineText: string) => void;

  /** The connection has ended. */
  readonly handleClose: (problem: Problem) => void;
}

/** An open or opening connection. */
export interface LineConnection {

  /** Sends one line. */
  readonly sendLine: (lineText: string) => void;

  /** Ends the connection. */
  readonly close: () => void;
}

/** Cuts a stream of text into lines. */
class LineSplitter {

  /** The start of a line whose end has not arrived yet. */
  private incompleteLine = NO_TEXT;

  /** Receives the lines. */
  private readonly handleLine: (lineText: string) => void;

  /**
   * Creates a splitter.
   *
   * @param handleLine Receives the lines.
   */
  constructor(handleLine: (lineText: string) => void) {

    // Keep the receiver.
    this.handleLine = handleLine;
  }

  /**
   * Adds received text.
   *
   * @param text The text.
   * @returns True while the stream makes sense.
   */
  addText(text: string): boolean {

    // The last piece has no line break yet.
    const pieces = `${this.incompleteLine}${text}`.split(LINE_END_PATTERN);

    // Keep the incomplete piece for the next time.
    this.incompleteLine = pieces.pop() ?? NO_TEXT;

    // Hand over the complete lines.
    this.deliverLines(pieces);

    // An endless line would fill the memory.
    return this.incompleteLine.length <= MAXIMUM_LINE_LENGTH;
  }

  /**
   * Hands over complete lines.
   *
   * @param lines The lines.
   * @returns Nothing.
   */
  private deliverLines(lines: readonly string[]): void {

    // Keep the order.
    lines.forEach((lineText) => this.deliverLine(lineText));
  }

  /**
   * Hands over one line. A line that breaks something must not end the program.
   *
   * @param lineText The line.
   * @returns Nothing.
   */
  private deliverLine(lineText: string): void {

    // The next line can be fine.
    try {

      // Hand it over.
      this.handleLine(lineText);
    } catch (failure) {

      // Explain the problem to developers. The line itself can be private.
      console.error("A line of the server caused a problem.", failure);
    }
  }
}

/**
 * Opens a socket. Everything that leaves this computer is encrypted.
 *
 * @param address Where the server listens.
 * @param handleOpen Is called once the connection is ready.
 * @returns The socket.
 */
function openSocket(address: IrcServerAddress, handleOpen: () => void): Socket {

  // A server on this computer needs no encryption, and usually has no certificate.
  return LOCAL_HOSTS.has(address.host)
    ? connectPlain({ host: address.host, port: address.port }, handleOpen)
    : connectEncrypted({ host: address.host, port: address.port, servername: address.host }, handleOpen);
}

/**
 * Explains why a connection failed.
 *
 * @param address Where the server should listen.
 * @param failure What the system reports.
 * @returns A sentence for people.
 */
function explainFailure(address: IrcServerAddress, failure: Error): Problem {

  // The report of the system helps whoever runs the server, so it goes into the details.
  return createProblem("Chatten cannot reach the IRC server {host}. Is this computer online, and is the address in Setup right?", "retry", { host: address.host, details: `${address.host}:${address.port}, ${failure.message}` });
}

/**
 * Connects to an IRC server.
 *
 * @param address Where the server listens.
 * @param handler Receives what happens.
 * @returns The connection.
 */
export function openLineConnection(address: IrcServerAddress, handler: LineHandler): LineConnection {

  // The system reports the reason before it reports the end.
  const closeReasons: Problem[] = [];

  // Lines can arrive in pieces.
  const lineSplitter = new LineSplitter(handler.handleLine);

  // Start connecting.
  const socket = openSocket(address, handler.handleOpen);

  // The server counts the connection from this moment.
  socket.once("connect", handler.handleReached);

  // Let the native decoder put split characters together.
  socket.setEncoding("utf8");

  // Cut the text into lines, and give up on a server that makes no sense.
  socket.on("data", (text) => {

    // The splitter tells whether the stream still makes sense.
    if (!lineSplitter.addText(String(text))) {

      // End the connection.
      socket.destroy();
    }
  });

  // Remember why the connection fails.
  socket.on("error", (failure) => closeReasons.push(explainFailure(address, failure)));

  // A server that says goodbye ends the connection.
  socket.on("end", () => socket.destroy());

  // Report the end together with the first reason.
  socket.on("close", () => handler.handleClose(closeReasons.at(FIRST_REASON) ?? createProblem("The server closed the connection.", "retry")));

  // Hide the socket.
  return {
    sendLine: (lineText) => {

      // A closing socket drops the line.
      if (socket.writable) {

        // Every line needs an end.
        socket.write(`${lineText}${LINE_END}`);
      }
    },
    close: () => {

      // Send what is waiting, and then hang up.
      socket.end(() => socket.destroy());
    },
  };
}
