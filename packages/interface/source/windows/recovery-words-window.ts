/**
 * The window with the recovery words. It asks for the password first, and for three of the words afterwards.
 */

// The controls.
import { readElement } from "@incordex/primitives";
import { createButtonRow, createLabelledField, createParagraph, createTextButton, type LabelledField } from "../components/controls.ts";
import { createWindowFrame } from "../components/window-frame.ts";
import { createElement } from "../foundation/elements.ts";
import { translate } from "../foundation/language.ts";
import type { OpenWindow, WindowContext } from "../foundation/window-context.ts";

/** Separates the words. */
const WORD_SEPARATOR = " ";

/** Nothing was typed, or nothing belongs to the window. */
const NO_TEXT = "";

/** How many words the person has to repeat. */
const REPEATED_WORD_COUNT = 3;

/** The first position. */
const FIRST_POSITION = 0;

/** People count from one. */
const FIRST_NUMBER = 1;

/** Half of the numbers between zero and one, which mixes a list. */
const MIDDLE = 0.5;

/** A word that the person has to repeat. */
interface AskedWord {

  /** The word. */
  readonly word: string;

  /** The field for the answer. */
  readonly field: LabelledField;
}

/**
 * Creates the lines of the list.
 *
 * @param words The words.
 * @returns The lines.
 */
function createWordElements(words: readonly string[]): readonly HTMLElement[] {

  // The list numbers them.
  return words.map((word, position) => createElement("li", { text: word, attributes: { "data-position": String(position) } }));
}

/**
 * Mixes numbers.
 *
 * @param numbers The numbers.
 * @returns The same numbers in a random order.
 */
function mixNumbers(numbers: readonly number[]): readonly number[] {

  // This is only a quiz, so a simple way is good enough.
  return numbers.toSorted(() => Math.random() - MIDDLE);
}

/**
 * Sorts numbers.
 *
 * @param numbers The numbers.
 * @returns The same numbers from small to large.
 */
function sortNumbers(numbers: readonly number[]): readonly number[] {

  // The smaller number comes first.
  return numbers.toSorted((leftNumber, rightNumber) => leftNumber - rightNumber);
}

/**
 * Creates the question about one word.
 *
 * @param words All words.
 * @param position The position of the word.
 * @returns The word with its field.
 */
function createQuestion(words: readonly string[], position: number): AskedWord {

  // People count from one.
  const label = translate("Word {number}", { number: String(position + FIRST_NUMBER) });

  // The field starts empty.
  return { word: readElement(words, position), field: createLabelledField({ identifier: `word-${position}`, label, type: "text", value: NO_TEXT }) };
}

/**
 * Creates several questions.
 *
 * @param words All words.
 * @param positions The positions of the words.
 * @returns The questions in the same order.
 */
function createQuestions(words: readonly string[], positions: readonly number[]): readonly AskedWord[] {

  // One question for each position.
  return positions.map((position) => createQuestion(words, position));
}

/**
 * Lists the fields of questions.
 *
 * @param askedWords The questions.
 * @returns The elements.
 */
function listFields(askedWords: readonly AskedWord[]): readonly HTMLElement[] {

  // The label belongs to the element.
  return askedWords.map(({ field }) => field.element);
}

/**
 * Chooses the words that the person has to repeat.
 *
 * @param words All words.
 * @returns A few words with their fields, in the order of the list.
 */
function chooseWords(words: readonly string[]): readonly AskedWord[] {

  // Put a few positions back into the order of the list.
  const positions = sortNumbers(mixNumbers(Array.from(words.keys())).slice(FIRST_POSITION, REPEATED_WORD_COUNT));

  // Ask for each of them.
  return createQuestions(words, positions);
}

/**
 * Checks the answers.
 *
 * @param askedWords The words with their fields.
 * @returns True when all of them are right.
 */
function areAnswersRight(askedWords: readonly AskedWord[]): boolean {

  // Capital letters and spaces make no difference.
  return askedWords.every(({ word, field }) => field.input.value.trim().toLowerCase() === word);
}

/**
 * Opens the window with the recovery words.
 *
 * @param context The window.
 * @returns The open window.
 */
export function openRecoveryWordsWindow(context: WindowContext): OpenWindow {

  // Draw the frame.
  const frame = createWindowFrame(context, true);

  // Name the window.
  frame.changeTitle(translate("Your Recovery Words"));

  // Whether the next step is to get coins.
  let isPostageMissing = false;

  // Whether the password was sent already.
  let isPasswordSent = false;

  // Whether the words are on the screen. Other windows can ask for them too.
  let isOpen = false;

  /**
   * Goes on after the last step.
   *
   * @returns Nothing.
   */
  function finish(): void {

    // Tell the desk, so that it stops to remind the person.
    context.sendCommand({ kind: "confirm-words" });

    // New people need coins next.
    if (isPostageMissing) {

      // Explain how that works.
      context.replaceWindow({ view: "saving", screenName: NO_TEXT });
    } else {

      // Everything is done.
      context.closeWindow();
    }
  }

  /**
   * Asks for the password.
   *
   * @returns Nothing.
   */
  function askForPassword(): void {

    // The field stays empty.
    const passwordField = createLabelledField({ identifier: "words-password", label: translate("Password"), type: "password", value: NO_TEXT });

    // Draw the question.
    frame.replaceContent([
      createParagraph(translate("Whoever has your recovery words can read all your chats. Please enter your password to see them.")),
      passwordField.element,
      createElement("p", { className: "problem", identifier: "problem", text: isPasswordSent ? translate("This is not your password.") : NO_TEXT, attributes: { role: "alert" } }),
      createButtonRow([
        createTextButton("show-words-button", translate("Show Words"), () => {

          // The next empty answer means a mistake.
          isPasswordSent = true;

          // Ask the desk.
          context.sendCommand({ kind: "reveal-words", password: passwordField.input.value });
        }),
        createTextButton("cancel-button", translate("Cancel"), context.closeWindow),
      ]),
    ]);

    // Start to type at once.
    passwordField.input.focus();
  }

  /**
   * Shows the words.
   *
   * @param words The words.
   * @returns Nothing.
   */
  function showWords(words: readonly string[]): void {

    // From now on, other answers of the desk change nothing.
    isOpen = true;

    // Explain, show and go on.
    frame.replaceContent([
      createParagraph(translate("Write these 24 words on paper, in this order. They bring back your buddies and all your chats on any computer. Whoever has them can read everything, and nobody can replace them when they are lost.")),
      createElement("ol", { className: "word-list", identifier: "word-list" }, createWordElements(words)),
      createButtonRow([
        createTextButton("done-button", translate("I wrote them down"), () => askForWords(words)),
        createTextButton("print-button", translate("Print..."), () => print()),
        createTextButton("later-button", translate("Later"), context.closeWindow),
      ]),
    ]);
  }

  /**
   * Asks for a few of the words.
   *
   * @param words All words.
   * @returns Nothing.
   */
  function askForWords(words: readonly string[]): void {

    // Choose new ones each time.
    const askedWords = chooseWords(words);

    // Mistakes appear below the fields.
    const problemElement = createElement("p", { className: "problem", identifier: "problem", attributes: { role: "alert" } });

    // Draw the questions.
    frame.replaceContent([
      createParagraph(translate("Let us check your paper. Please type these three words.")),
      createElement("div", { className: "field-row", identifier: "word-fields" }, listFields(askedWords)),
      problemElement,
      createButtonRow([
        createTextButton("check-words-button", translate("Check"), () => {

          // All of them must be right.
          if (areAnswersRight(askedWords)) {

            // The paper is good.
            finish();
          } else {

            // Say it without telling which one.
            problemElement.textContent = translate("At least one word is wrong. Please look at your paper again.");
          }
        }),
        createTextButton("back-button", translate("Back"), () => showWords(words)),
      ]),
    ]);

    // Start to type at once.
    readElement(askedWords, FIRST_POSITION).field.input.focus();
  }

  // New words need no password, so try without one.
  context.sendCommand({ kind: "reveal-words", password: NO_TEXT });

  // Wait for the answer.
  return {
    handleEvent: (event) => {

      // Remember what comes after the words.
      if (event.kind === "snapshot") {

        // Without coins, the next window explains them.
        isPostageMissing = event.snapshot.archive.state === "needs-postage";
      }

      // The words stay as they are.
      if (event.kind === "recovery-words" && !isOpen) {

        // Empty words mean that the password is missing or wrong.
        if (event.recoveryWords === NO_TEXT) {

          // Ask for it.
          askForPassword();
        } else {

          // Show them.
          showWords(event.recoveryWords.split(WORD_SEPARATOR));
        }
      }
    },
  };
}
