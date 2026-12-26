/**
 * Knows whose presence matters, and how to learn it from this server.
 *
 * New servers keep a list and report every change (MONITOR), but many only for a hundred names. The others have to
 * be asked again and again (ISON).
 */

// Names and lists.
import { cutIntoPieces, normalizeScreenName } from "@chatten/foundation";

/** Announces the list of the server. */
const LIST_FEATURE = "MONITOR";

/** Stands between a feature and its value. */
const VALUE_MARK = "=";

/** The feature has no value, because the list has no end. */
const NO_VALUE = "";

/** The most nicknames in one line. */
const NICKNAMES_PER_LINE = 15;

/** The most questions at one time. With more names, the questions take turns. */
const QUESTIONS_PER_ROUND = 4;

/** The start of a list. */
const FIRST_POSITION = 0;

/** One question. */
const ONE_QUESTION = 1;

/** The server keeps no list. */
const NO_ROOM = 0;

/**
 * Brings names into the form for comparisons.
 *
 * @param screenNames The names.
 * @returns The names in the same order.
 */
function normalizeAll(screenNames: readonly string[]): readonly string[] {

  // Each name is changed alone.
  return screenNames.map((screenName) => normalizeScreenName(screenName));
}

/** Watches people. */
export class PresenceWatcher {

  /** Sends a line. */
  private readonly sendQuestion: (lineText: string) => void;

  /** Hears who came or went. */
  private readonly reportPresence: (screenName: string, isOnline: boolean) => void;

  /** How many names the server keeps. */
  private listLength = NO_ROOM;

  /** The names on the list of the server, in the form for comparisons. */
  private readonly listedNames = new Set<string>();

  /** The names that have to be asked, in the form for comparisons. The ones that have waited longest come first. */
  private readonly askedNames = new Set<string>();

  /** The names of each question without an answer. The answers come in the same order. */
  private readonly openQuestions: (readonly string[])[] = [];

  /**
   * Starts with nobody.
   *
   * @param sendQuestion Sends a line.
   * @param reportPresence Hears who came or went. It ignores what it knows already.
   */
  constructor(sendQuestion: (lineText: string) => void, reportPresence: (screenName: string, isOnline: boolean) => void) {

    // Keep the way to the server.
    this.sendQuestion = sendQuestion;

    // Keep the way to the program.
    this.reportPresence = reportPresence;
  }

  /**
   * Reads what the server says about itself.
   *
   * @param features The features of the server.
   * @returns Nothing.
   */
  readFeatures(features: readonly string[]): void {

    // Most of them do not matter here.
    features.forEach((feature) => this.readFeature(feature));
  }

  /**
   * Starts to watch people.
   *
   * @param screenNames The screen names.
   * @returns Nothing.
   */
  watch(screenNames: readonly string[]): void {

    // Compare in one form only.
    const wantedNames = normalizeAll(screenNames);

    // The list of the server has only so much room.
    const listableNames = this.listNames(wantedNames);

    // The others have to be asked.
    const otherNames = this.selectUnlisted(wantedNames);

    // Put them on the list.
    this.sendListed(cutIntoPieces(listableNames, NICKNAMES_PER_LINE));

    // Remember the others.
    this.remember(otherNames);

    // Ask for them at once.
    this.askPieces(cutIntoPieces(otherNames, NICKNAMES_PER_LINE));
  }

  /**
   * Asks for the names that are not on the list of the server.
   *
   * @returns Nothing.
   */
  askAgain(): void {

    // The ones that have waited longest take their turn. An old server that is slow gets no second round.
    const names = this.openQuestions.length > FIRST_POSITION ? [] : Array.from(this.askedNames).slice(FIRST_POSITION, NICKNAMES_PER_LINE * QUESTIONS_PER_ROUND);

    // They go to the end of the row.
    this.remember(names);

    // Ask for them.
    this.askPieces(cutIntoPieces(names, NICKNAMES_PER_LINE));
  }

  /**
   * Reads a report of the server.
   *
   * @param screenNames Who came or went.
   * @param isOnline Whether they came.
   * @returns Nothing.
   */
  processReport(screenNames: readonly string[], isOnline: boolean): void {

    // Each person is reported alone.
    screenNames.forEach((screenName) => this.reportPresence(normalizeScreenName(screenName), isOnline));
  }

  /**
   * Reads which names did not fit on the list of the server.
   *
   * @param namesText The names, separated by commas.
   * @returns Nothing.
   */
  processFullList(namesText: string): void {

    // They have to be asked instead.
    const names = normalizeAll(namesText.split(","));

    // They are not on the list.
    this.unlist(names);

    // The list has no more room than this.
    this.listLength = this.listedNames.size;

    // Watch them in the other way.
    this.watch(names);
  }

  /**
   * Reads the answer to a question.
   *
   * @param onlineText The names of everybody who is online.
   * @returns Nothing.
   */
  processAnswer(onlineText: string): void {

    // Everybody else of the same question is offline.
    const onlineNames = new Set(normalizeScreenName(onlineText).split(" "));

    // The oldest question belongs to it.
    this.reportAnswer(this.openQuestions.splice(FIRST_POSITION, ONE_QUESTION).flat(), onlineNames);
  }

  /**
   * Reads one feature.
   *
   * @param feature The feature.
   * @returns Nothing.
   */
  private readFeature(feature: string): void {

    // Most features have a value.
    const [featureName, valueText = NO_VALUE] = feature.split(VALUE_MARK);

    // Only one feature is about names.
    if (featureName === LIST_FEATURE) {

      // The value is the length of the list.
      this.listLength = valueText === NO_VALUE ? Number.POSITIVE_INFINITY : Number(valueText);
    }
  }

  /**
   * Puts as many names on the list as there is room for.
   *
   * @param wantedNames The names.
   * @returns The names that are on it now.
   */
  private listNames(wantedNames: readonly string[]): readonly string[] {

    // A name that is on it already needs no room.
    return wantedNames.filter((wantedName) => this.listName(wantedName));
  }

  /**
   * Puts a name on the list, if there is room.
   *
   * @param wantedName The name.
   * @returns True when it is on the list now.
   */
  private listName(wantedName: string): boolean {

    // The server counts in the same way.
    if (this.listedNames.size < this.listLength) {

      // Remember it.
      this.listedNames.add(wantedName);
    }

    // It can be on the list since earlier.
    return this.listedNames.has(wantedName);
  }

  /**
   * Selects the names that are not on the list of the server.
   *
   * @param names The names.
   * @returns The names that have to be asked.
   */
  private selectUnlisted(names: readonly string[]): readonly string[] {

    // Look for each one.
    return names.filter((name) => !this.listedNames.has(name));
  }

  /**
   * Takes names off the list, because the server did not accept them.
   *
   * @param names The names.
   * @returns Nothing.
   */
  private unlist(names: readonly string[]): void {

    // The server knows it already.
    names.forEach((name) => this.listedNames.delete(name));
  }

  /**
   * Sends names for the list of the server.
   *
   * @param namePieces The names, in pieces that fit into a line.
   * @returns Nothing.
   */
  private sendListed(namePieces: readonly (readonly string[])[]): void {

    // The server answers with the present state of each one.
    namePieces.forEach((names) => this.sendQuestion(`MONITOR + ${names.join(",")}`));
  }

  /**
   * Remembers names for later questions, at the end of the row.
   *
   * @param names The names.
   * @returns Nothing.
   */
  private remember(names: readonly string[]): void {

    // Keep their order.
    names.forEach((name) => this.moveToEnd(name));
  }

  /**
   * Puts a name at the end of the row.
   *
   * @param name The name.
   * @returns Nothing.
   */
  private moveToEnd(name: string): void {

    // It can stand further in front.
    this.askedNames.delete(name);

    // Now it is the last one.
    this.askedNames.add(name);
  }

  /**
   * Asks who is online.
   *
   * @param namePieces The names, in pieces that fit into a line.
   * @returns Nothing.
   */
  private askPieces(namePieces: readonly (readonly string[])[]): void {

    // One line is one question.
    namePieces.forEach((names) => this.askPiece(names));
  }

  /**
   * Asks one question.
   *
   * @param names The names.
   * @returns Nothing.
   */
  private askPiece(names: readonly string[]): void {

    // The answer does not say what was asked.
    this.openQuestions.push(names);

    // Ask.
    this.sendQuestion(`ISON ${names.join(" ")}`);
  }

  /**
   * Reports the answer to a question.
   *
   * @param names The names of the question.
   * @param onlineNames Who of them is online.
   * @returns Nothing.
   */
  private reportAnswer(names: readonly string[], onlineNames: ReadonlySet<string>): void {

    // The receiver ignores what it already knows.
    names.forEach((name) => this.reportPresence(name, onlineNames.has(name)));
  }
}
