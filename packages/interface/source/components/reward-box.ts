/**
 * The box about the deposit of the own node, and about what it wins.
 */

// The state, the controls and the words.
import type { NodeView, RewardView } from "@chatten/desk-protocol";
import { createElement } from "../foundation/elements.ts";
import { translate } from "../foundation/language.ts";
import type { WindowContext } from "../foundation/window-context.ts";
import { askFirst } from "./boxes.ts";
import { createChoiceRow, createSwitchChoices } from "./choice-row.ts";
import { createLabelledField, createTextButton } from "./controls.ts";

/** Takes the whole deposit back. */
const NO_COINS_TEXT = "0";

/** An empty text. */
const NO_TEXT = "";

/** The amount that stands in the field at first. */
const FIRST_AMOUNT = "5";

/** The smallest deposit in coins. */
const SMALLEST_AMOUNT = 1;

/** No piece takes part yet. */
const NO_PIECES = 0;

/** One line with a name and a value. */
interface Fact {

  /** The name of the line for tests and styles. */
  readonly identifier: string;

  /** What it is about. */
  readonly label: string;

  /** The value. */
  readonly text: string;
}

/**
 * Describes the deposit and its wins in a few lines.
 *
 * @param rewards The deposit.
 * @returns The lines in order.
 */
export function listRewardFacts(rewards: RewardView): readonly Fact[] {

  // The deposit changes with the next blocks.
  const depositText = rewards.isSettled ? translate("{amount} coins", { amount: rewards.depositedText }) : translate("{amount} of {wanted} coins, the rest follows with the next blocks", { amount: rewards.depositedText, wanted: rewards.wantedText });

  // Taking everything back is something else.
  const endingText = translate("{amount} coins are on their way back to your postage", { amount: rewards.depositedText });

  // There may be no data yet, or the list of pieces waits for a block.
  const heldText = rewards.answeredPieceCount === NO_PIECES ? translate("nothing takes part yet") : translate("{count} pieces take part", { count: String(rewards.answeredPieceCount) });

  // Most people leave it off.
  const heldFacts = rewards.isEarningWithHeldData ? [{ identifier: "held", label: translate("Held data"), text: heldText }] : [];

  // The most important line comes first.
  return [
    { identifier: "deposit", label: translate("Deposit"), text: rewards.wantedText === NO_COINS_TEXT ? endingText : depositText },
    { identifier: "won", label: translate("Won so far"), text: translate("{amount} coins, wins: {count}", { amount: rewards.earnedText, count: String(rewards.winCount) }) },
    { identifier: "daily", label: translate("On an average day"), text: translate("about {amount} coins", { amount: rewards.dailyText }) },
    { identifier: "ready", label: translate("Ready for questions"), text: translate("about {kept} of {needed} recent blocks", { kept: String(rewards.keptBlockCount), needed: String(rewards.neededBlockCount) }) },
    ...heldFacts,
  ];
}

/**
 * Draws the lines.
 *
 * @param facts The lines.
 * @returns The elements in the same order.
 */
function createFactLines(facts: readonly Fact[]): readonly HTMLElement[] {

  // The name stands on the left, and the value on the right.
  return facts.map((fact) => createElement("li", { className: "held-line", attributes: { "data-fact": fact.identifier } }, [createElement("span", { className: "fact-name", text: fact.label }), createElement("span", { className: "fact-value", text: fact.text })]));
}

/** The box. It stays the same while numbers change, so that nobody loses a half-typed amount. */
export class RewardBox {

  /** The window. */
  private readonly context: WindowContext;

  /** What the box is about at the moment. */
  private readonly textElement = createElement("p", { className: "small-text", identifier: "reward-text" });

  /** The deposit and the wins. */
  private readonly factList = createElement("ul", { className: "held-list", identifier: "reward-facts" });

  /** The amount. */
  private readonly amountField = createLabelledField({ identifier: "deposit-amount", label: translate("Deposit in coins"), type: "text", value: FIRST_AMOUNT });

  /** Mistakes in the field. */
  private readonly problemElement = createElement("p", { className: "problem", identifier: "deposit-problem", attributes: { role: "alert" } });

  /** Changes the deposit. */
  private readonly depositButton = createTextButton("deposit-button", translate("Deposit"), () => this.deposit());

  /** Ends the deposit. */
  private readonly returnButton = createTextButton("return-deposit-button", translate("Take It Back"), () => this.takeBack());

  /** The field and the buttons. */
  private readonly formElement = createElement("div", { className: "node-choices", identifier: "deposit-form" }, [this.amountField.element, this.problemElement, createElement("div", { className: "section-buttons", identifier: "deposit-buttons" }, [this.returnButton, this.depositButton])]);

  /** The place of the switch for held data. */
  private readonly switchPlace = createElement("div", { identifier: "held-data-switch-place" });

  /** The switch for held data, and its warning. */
  private readonly heldDataElement = createElement("div", { className: "node-choices", identifier: "held-data-earning" }, [this.switchPlace, createElement("p", { className: "small-text", text: translate("Every win with held data shows everybody, forever, one piece that you hold and the address that wins. Over time, people can find out who your buddies are.") })]);

  /** Whether held data takes part. */
  private isEarningWithHeldData = false;

  /** To whom the deposit in the field belongs, so that the field is filled only once. */
  private filledFor = NO_TEXT;

  /** The whole box. */
  readonly element = createElement("section", { className: "group-box", identifier: "reward-group" }, [createElement("h2", { className: "group-title", text: translate("Rewards") }), this.textElement, this.factList, this.formElement, this.heldDataElement]);

  /**
   * Creates the box.
   *
   * @param context The window.
   */
  constructor(context: WindowContext) {

    // The buttons send commands.
    this.context = context;

    // Off is the safe side.
    this.drawSwitch();
  }

  /**
   * Shows a state.
   *
   * @param node The own node.
   * @param ownName The screen name at this computer, or an empty text before the sign-on.
   * @returns Nothing.
   */
  update(node: NodeView, ownName: string): void {

    // The deposit can belong to somebody else.
    const isOwn = ownName !== NO_TEXT && (node.rewards.ownerName === NO_TEXT || node.rewards.ownerName.toLowerCase() === ownName.toLowerCase());

    // Nothing is deposited yet, or something is.
    const hasDeposit = node.rewards.ownerName !== NO_TEXT;

    // Say what is possible now.
    this.textElement.textContent = this.describe(node, ownName, isOwn);

    // Numbers only make sense with a running node.
    this.factList.replaceChildren(...(hasDeposit && node.settings.isSwitchedOn ? createFactLines(listRewardFacts(node.rewards)) : []));

    // A deposit needs a running node and its owner.
    this.formElement.hidden = !node.settings.isSwitchedOn || !isOwn;

    // Without a deposit, nothing comes back.
    this.returnButton.hidden = !hasDeposit || node.rewards.wantedText === NO_COINS_TEXT;

    // The same button does both.
    this.depositButton.textContent = hasDeposit ? translate("Change Deposit") : translate("Deposit");

    // Without a deposit, held data cannot win.
    this.heldDataElement.hidden = this.formElement.hidden || !hasDeposit;

    // Draw the switch only after a change, so that the keyboard keeps its place.
    if (node.rewards.isEarningWithHeldData !== this.isEarningWithHeldData) {

      // Remember it.
      this.isEarningWithHeldData = node.rewards.isEarningWithHeldData;

      // Press the other side.
      this.drawSwitch();
    }

    // The field starts with the present deposit.
    this.fillOnce(node.rewards);
  }

  /**
   * Explains the present situation.
   *
   * @param node The own node.
   * @param ownName The screen name at this computer.
   * @param isOwn Whether the person may change the deposit.
   * @returns The words.
   */
  private describe(node: NodeView, ownName: string, isOwn: boolean): string {

    // Somebody else on the same computer was faster.
    if (!isOwn && ownName !== NO_TEXT) {

      // Name the person.
      return translate("The deposit on this computer belongs to {name}. Only this name can change it.", { name: node.rewards.ownerName });
    }

    // A deposit without a node wins nothing.
    if (!node.settings.isSwitchedOn) {

      // Say what helps.
      return node.rewards.ownerName === NO_TEXT ? translate("Switch on your node to win new coins with a deposit.") : translate("Your node is off, so your deposit wins nothing. Switch it on, also to take the deposit back.");
    }

    // A key of the person needs the words or the password.
    if (ownName === NO_TEXT) {

      // Say what helps.
      return translate("Sign on to change your deposit.");
    }

    // Another computer can have been lost.
    if (node.rewards.foundText !== NO_TEXT) {

      // The deposit is not lost.
      return translate("Another computer of yours has deposited {amount} coins. Enter the amount here to look after it on this computer.", { amount: node.rewards.foundText });
    }

    // The node explains its problems in English, but a missing rest is no problem while it is on its way.
    return node.rewards.isSettled && node.rewards.problemText !== NO_TEXT
      ? node.rewards.problemText
      : translate("With every block, some deposits win new coins. A larger deposit wins more often. It stays yours, and comes back whenever you want. What you win becomes postage.");
  }

  /**
   * Fills the field, unless this was done already.
   *
   * @param rewards The deposit.
   * @returns Nothing.
   */
  private fillOnce(rewards: RewardView): void {

    // Somebody may be typing.
    if (rewards.ownerName !== this.filledFor) {

      // Remember it.
      this.filledFor = rewards.ownerName;

      // Start with what is there.
      this.amountField.input.value = rewards.ownerName === NO_TEXT || rewards.wantedText === NO_COINS_TEXT ? FIRST_AMOUNT : rewards.wantedText;
    }
  }

  /**
   * Draws the switch for held data.
   *
   * @returns Nothing.
   */
  private drawSwitch(): void {

    // The desk decides, so the switch moves only after its answer.
    this.switchPlace.replaceChildren(createChoiceRow("held-data-switch", translate("Win with held data too"), createSwitchChoices(), () => (this.isEarningWithHeldData ? "on" : "off"), (value) => this.changeHeldDataEarning(value === "on")));
  }

  /**
   * Lets held data take part, or stops it.
   *
   * @param isWanted Whether the person wants it.
   * @returns Nothing.
   */
  private changeHeldDataEarning(isWanted: boolean): void {

    // Nothing that was shown can be taken back, so this needs a question. Switching off does not.
    if (isWanted && !this.isEarningWithHeldData) {

      // Say what happens.
      askFirst(translate("Win with held data too? Every such win shows everybody, forever, one piece that you hold and the address that wins. Over time, people can find out who your buddies are. Switching it off later takes nothing back."), translate("Switch On"), () => this.context.sendCommand({ kind: "change-held-data-earning", isWanted }));
    } else if (!isWanted) {

      // At once.
      this.context.sendCommand({ kind: "change-held-data-earning", isWanted });
    }
  }

  /**
   * Asks before coins leave the postage.
   *
   * @returns Nothing.
   */
  private deposit(): void {

    // People in many countries write a comma.
    const amountText = this.amountField.input.value.trim().replace(",", ".");

    // The desk checks the amount once more.
    const isGood = Number(amountText) >= SMALLEST_AMOUNT;

    // Show the problem, or remove the old one.
    this.problemElement.textContent = isGood ? NO_TEXT : translate("A deposit needs at least one whole coin.");

    // Only a good amount goes on.
    if (isGood) {

      // The key of the deposit is less safe than all others.
      askFirst(translate("Bring your deposit to {amount} coins? They come from your postage and get a wallet of their own. Its key lies open on this computer, so whoever can read your files could take them. Your 24 words open this wallet too.", { amount: amountText }), translate("Deposit"), () => this.context.sendCommand({ kind: "change-deposit", amountText }));
    }
  }

  /**
   * Takes the whole deposit back.
   *
   * @returns Nothing.
   */
  private takeBack(): void {

    // This can be changed again at any time, so nobody has to be asked.
    this.context.sendCommand({ kind: "change-deposit", amountText: NO_COINS_TEXT });
  }
}
