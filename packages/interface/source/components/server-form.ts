/**
 * The fields for both servers, with a button that tries them. Setup and the first start share it.
 */

// The protocol, the controls and the elements.
import type { ServerSettings, ServersTestedEvent } from "@chatten/desk-protocol";
import type { Problem } from "@chatten/foundation";
import { createElement } from "../foundation/elements.ts";
import { translate } from "../foundation/language.ts";
import type { WindowContext } from "../foundation/window-context.ts";
import { createLabelledField, createTextButton } from "./controls.ts";

/** The smallest port. */
const SMALLEST_PORT = 1;

/** The largest port. */
const LARGEST_PORT = 65_535;

/** Finds a space in the name of a computer. */
const SPACE_PATTERN = /\s/u;

/** Nothing is wrong, or nothing was typed. */
const NO_TEXT = "";

/** The fields of both servers. */
export interface ServerForm {

  /** The fields and the results. */
  readonly content: readonly Node[];

  /** The button that tries both servers. */
  readonly testButton: HTMLElement;

  /** Keeps the servers when they make sense. It returns whether they do. */
  readonly save: () => boolean;

  /** Shows whether the servers answer. */
  readonly showResults: (event: ServersTestedEvent) => void;
}

/**
 * Tells whether a text can be the name of a computer.
 *
 * @param host The text.
 * @returns True when it is not empty and has no spaces.
 */
export function isHostName(host: string): boolean {

  // The connection finds out whether the computer exists.
  return host !== NO_TEXT && !SPACE_PATTERN.test(host);
}

/**
 * Tells whether a number can be a port.
 *
 * @param port The number.
 * @returns True for whole numbers in the right range.
 */
export function isPort(port: number): boolean {

  // An empty field gives something that is no whole number.
  return Number.isInteger(port) && port >= SMALLEST_PORT && port <= LARGEST_PORT;
}

/**
 * Finds out what is wrong with the settings of the servers.
 *
 * @param settings The settings as typed.
 * @returns The problem, or an empty text.
 */
export function findServerProblem(settings: ServerSettings): string {

  // Both computers need a name.
  const hasHosts = isHostName(settings.ircHost) && isHostName(settings.nodeHost);

  // A wrong name is the first problem.
  if (!hasHosts) {

    // Explain it.
    return translate("Please enter the name or the address of both computers, without spaces.");
  }

  // An empty field is no number at all.
  const hasPorts = isPort(settings.ircPort) && isPort(settings.nodePort);

  // Explain what a port is.
  return hasPorts ? NO_TEXT : translate("A port is a whole number between 1 and 65535.");
}

/**
 * Shows the result for one server.
 *
 * @param resultElement The line below the fields of the server.
 * @param problem The problem. Its text is empty when the server fits.
 * @returns Nothing.
 */
function showResult(resultElement: HTMLElement, problem: Problem): void {

  // An empty problem is good news.
  const isGood = problem.text === NO_TEXT;

  // Say it in words, because not everybody can tell the colors apart.
  resultElement.textContent = isGood ? translate("✓ It answers and fits.") : translate(problem.text, problem.values);

  // The style sheet knows both colors.
  resultElement.dataset["isGood"] = String(isGood);
}

/**
 * Creates the fields of both servers.
 *
 * @param context The window.
 * @param settings The present settings.
 * @returns The fields.
 */
export function createServerForm(context: WindowContext, settings: ServerSettings): ServerForm {

  // The IRC server.
  const ircHost = createLabelledField({ identifier: "irc-host", label: translate("Host"), type: "text", value: settings.ircHost });

  // Its port.
  const ircPort = createLabelledField({ identifier: "irc-port", label: translate("Port"), type: "number", value: String(settings.ircPort) });

  // The Incordex node.
  const nodeHost = createLabelledField({ identifier: "node-host", label: translate("Host"), type: "text", value: settings.nodeHost });

  // Its port.
  const nodePort = createLabelledField({ identifier: "node-port", label: translate("Port"), type: "number", value: String(settings.nodePort) });

  // Mistakes appear below the fields.
  const problemElement = createElement("p", { className: "problem", identifier: "server-problem", attributes: { role: "alert" } });

  // The results stand beside their server.
  const ircResult = createElement("p", { className: "server-result", identifier: "irc-result", attributes: { role: "status" } });

  // The node has one too.
  const nodeResult = createElement("p", { className: "server-result", identifier: "node-result", attributes: { role: "status" } });

  /**
   * Reads the fields and sends them to the desk, when they make sense.
   *
   * @param kind What the desk has to do with them.
   * @returns True when they make sense.
   */
  function send(kind: "change-settings" | "test-servers"): boolean {

    // Read all fields.
    const newSettings = { ircHost: ircHost.input.value.trim(), ircPort: ircPort.input.valueAsNumber, nodeHost: nodeHost.input.value.trim(), nodePort: nodePort.input.valueAsNumber };

    // Check them.
    const problem = findServerProblem(newSettings);

    // Show the problem, or remove the old one.
    problemElement.textContent = problem;

    // Only good settings leave the window.
    if (problem === NO_TEXT) {

      // The desk does the rest.
      context.sendCommand({ kind, settings: newSettings });
    }

    // Tell how it went.
    return problem === NO_TEXT;
  }

  /**
   * Asks the desk to try both servers.
   *
   * @returns Nothing.
   */
  function test(): void {

    // Wrong fields cannot be tried.
    if (send("test-servers")) {

      // The answer takes a moment.
      ircResult.textContent = translate("Trying...");

      // Both are tried at the same time.
      nodeResult.textContent = translate("Trying...");
    }
  }

  // Hand out everything.
  return {
    content: [
      createElement("section", { className: "group-box", identifier: "irc-group" }, [
        createElement("h2", { className: "group-title", text: translate("IRC server: checks your password") }),
        createElement("div", { className: "field-row" }, [ircHost.element, ircPort.element]),
        ircResult,
        createElement("p", { className: "small-text", text: translate("Usually port 6697. The connection is encrypted unless the server runs on this computer.") }),
      ]),
      createElement("section", { className: "group-box", identifier: "node-group" }, [
        createElement("h2", { className: "group-title", text: translate("Incordex node: keeps your chats") }),
        createElement("div", { className: "field-row" }, [nodeHost.element, nodePort.element]),
        nodeResult,
        createElement("p", { className: "small-text", text: translate("Best is a node of your own on this computer.") }),
      ]),
      problemElement,
    ],
    testButton: createTextButton("test-servers-button", translate("Test Connection"), test),
    save: () => send("change-settings"),
    showResults: (event) => {

      // The first server.
      showResult(ircResult, event.ircProblem);

      // The second server.
      showResult(nodeResult, event.nodeProblem);
    },
  };
}
