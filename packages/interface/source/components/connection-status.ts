/**
 * Shows how the connection to the IRC server is: one line in the buddy list, and a longer report in Setup.
 */

// The state and the elements.
import type { ConnectionGapView, ConnectionView } from "@chatten/desk-protocol";
import { createButton, createElement } from "../foundation/elements.ts";
import { translate } from "../foundation/language.ts";
import { describeDuration, describeRest, describeTime } from "../foundation/times.ts";

/** The line counts down once in a second. */
const TICK_IN_MILLISECONDS = 1_000;

/** Something that has not happened. */
const NEVER = 0;

/** Nothing to say. */
const NO_TEXT = "";

/**
 * Describes a connection that needs the attention of the person.
 *
 * @param connection The connection.
 * @returns The words, or an empty text when everything is good.
 */
function describeTrouble(connection: ConnectionView): string {

  // Each state has its own words.
  switch (connection.state) {
    case "none":
    case "steady":
      return NO_TEXT;
    case "unsteady":
      return translate("The connection is unsteady.");
    case "elsewhere":
      return translate("You are signed on at another computer.");
    case "connecting":
      return translate("No connection. Trying now...");
    case "waiting":
      return translate("No connection. Next try {time}.", { time: describeRest(connection.nextAttemptAt - Date.now()) });
  }
}

/** The line in the buddy list. It is invisible as long as everything is good. */
export class ConnectionLine {

  /** The words. */
  private readonly textElement = createElement("span", { className: "connection-text", identifier: "connection-text" });

  /** Tries at once. */
  private readonly button: HTMLButtonElement;

  /** The whole line. */
  readonly element: HTMLElement;

  /** The state that the line shows. */
  private readonly connections: ConnectionView[] = [];

  /**
   * Creates the line.
   *
   * @param connectNow Tries at once.
   */
  constructor(connectNow: () => void) {

    // The words of the button depend on the state.
    this.button = createButton({ className: "link-button", identifier: "connect-now-button" }, connectNow);

    // Screen readers say changes in a pause.
    this.element = createElement("div", { className: "connection-line", identifier: "connection-line", attributes: { role: "status" } }, [this.textElement, this.button]);

    // Nothing is wrong at first.
    this.element.hidden = true;

    // The time goes on without new states.
    setInterval(() => this.count(), TICK_IN_MILLISECONDS);
  }

  /**
   * Shows a state.
   *
   * @param connection The connection.
   * @returns Nothing.
   */
  update(connection: ConnectionView): void {

    // Keep it for the countdown.
    this.connections.splice(NEVER, this.connections.length, connection);

    // A click makes sense while nothing happens by itself.
    this.button.hidden = connection.state !== "waiting" && connection.state !== "elsewhere";

    // Another computer loses the name with a click.
    this.button.textContent = connection.state === "elsewhere" ? translate("Sign on here") : translate("Connect now");

    // Write the words.
    this.count();
  }

  /**
   * Writes the words again, because time goes on.
   *
   * @returns Nothing.
   */
  private count(): void {

    // Before the first state, there is nothing to write.
    this.connections.forEach((connection) => this.write(describeTrouble(connection)));
  }

  /**
   * Writes words, if they are new.
   *
   * @param text The words.
   * @returns Nothing.
   */
  private write(text: string): void {

    // A repetition would disturb screen readers.
    if (this.textElement.textContent !== text) {

      // Write them.
      this.textElement.textContent = text;
    }

    // A good connection needs no line.
    this.element.hidden = text === NO_TEXT;
  }
}

/**
 * Describes one gap.
 *
 * @param gap The gap.
 * @returns The line of the report.
 */
function createGapLine(gap: ConnectionGapView): HTMLElement {

  // An open gap has no end yet.
  const lengthText = gap.endedAt === NEVER ? translate("still open") : describeDuration(gap.endedAt - gap.startedAt);

  // The time stands in front, and the reason below.
  return createElement("li", { className: "gap-line", attributes: { "data-started-at": String(gap.startedAt) } }, [
    createElement("span", { className: "gap-time", text: `${describeTime(gap.startedAt)}, ${lengthText}` }),
    createElement("span", { className: "gap-reason", text: translate(gap.problem.text, gap.problem.values) }),
  ]);
}

/**
 * Creates the list of all gaps, the newest one first.
 *
 * @param gaps The gaps in order.
 * @returns The lines.
 */
function createGapLines(gaps: readonly ConnectionGapView[]): readonly HTMLElement[] {

  // The newest one matters most.
  return gaps.toReversed().map((gap) => createGapLine(gap));
}

/**
 * Creates the report for Setup.
 *
 * @param connection The connection.
 * @returns The elements in order.
 */
export function createConnectionReport(connection: ConnectionView): readonly Node[] {

  // Before the sign-on, there is nothing to report.
  if (connection.state === "none") {

    // Say it.
    return [createElement("p", { className: "paragraph", text: translate("You are not signed on.") })];
  }

  // A problem is more important than the time.
  const troubleText = describeTrouble(connection);

  // Tell the present state first.
  return [
    createElement("p", { className: "paragraph", identifier: "connection-state", text: troubleText === NO_TEXT ? translate("Connected since {time}.", { time: describeTime(connection.connectedAt) }) : troubleText }),
    createElement("p", {
      className: "small-text",
      identifier: "connection-gaps",
      text: connection.gapCount === NEVER ? translate("No gaps since you signed on.") : translate("Gaps since you signed on: {count}, {duration} altogether.", { count: String(connection.gapCount), duration: describeDuration(connection.gapMilliseconds) }),
    }),
    ...(connection.isPersistent ? [createElement("p", { className: "small-text", identifier: "persistence-hint", text: translate("This server shows you as online even after you sign off.") })] : []),
    createElement("ol", { className: "gap-list", identifier: "gap-list" }, createGapLines(connection.gaps)),
  ];
}
