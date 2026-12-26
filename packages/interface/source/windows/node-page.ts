/**
 * The page of Setup about the own node of Incordex.
 */

// The state, the controls and the words.
import type { HeldPersonView, NodeSettings, NodeView } from "@chatten/desk-protocol";
import { askFirst, showToast } from "../components/boxes.ts";
import { type Choice, createChoiceRow, createSwitchChoices } from "../components/choice-row.ts";
import { createLabelledField, createTextButton, type LabelledField } from "../components/controls.ts";
import { chooseNodeColor, describeNode } from "../components/node-status.ts";
import { RewardBox } from "../components/reward-box.ts";
import { isHostName, isPort } from "../components/server-form.ts";
import { createElement } from "../foundation/elements.ts";
import { describeSize } from "../foundation/file-reader.ts";
import { translate } from "../foundation/language.ts";
import type { WindowContext } from "../foundation/window-context.ts";

/** The bytes of a megabyte, as the node counts them. */
const BYTES_IN_MEGABYTE = 1_000_000;

/** Nothing. */
const NONE = 0;

/** An empty text. */
const NO_TEXT = "";

/** The choices for the space. The value is in megabytes. */
const SPACE_CHOICES: readonly Choice<string>[] = [
  { value: "250", label: "250 MB" },
  { value: "1000", label: "1 GB" },
  { value: "5000", label: "5 GB" },
  { value: "20000", label: "20 GB" },
];

/** The fields with addresses. */
interface AddressFields {

  /** The name of the computer with the full node. */
  readonly host: LabelledField;

  /** The port of the full node for light clients. */
  readonly port: LabelledField;

  /** The own port for others. */
  readonly sharingPort: LabelledField;
}

/**
 * Describes what is held for one person.
 *
 * @param person The person.
 * @returns The line.
 */
function createPersonLine(person: HeldPersonView): HTMLElement {

  // New pieces arrive one after the other.
  const sizeText = person.missingPieceCount > NONE ? translate("{size}, more on its way", { size: describeSize(person.heldByteLength) }) : describeSize(person.heldByteLength);

  // The name stands on the left, and the size on the right.
  return createElement("li", { className: "held-line", attributes: { "data-screen-name": person.screenName } }, [
    createElement("span", { className: "held-name", text: person.isOwn ? translate("{name} (you)", { name: person.screenName }) : person.screenName }),
    createElement("span", { className: "held-size", text: person.heldByteLength === NONE && person.missingPieceCount === NONE ? translate("nothing yet") : sizeText }),
  ]);
}

/**
 * Describes what is held for everybody.
 *
 * @param people The people.
 * @returns The lines in the same order.
 */
function createPersonLines(people: readonly HeldPersonView[]): readonly HTMLElement[] {

  // The own person comes first.
  return people.map(createPersonLine);
}

/** The page. It stays the same while numbers change, so that the keyboard keeps its place. */
export class NodePage {

  /** The window. */
  private readonly context: WindowContext;

  /** The newest state. The list has at most one element. */
  private readonly views: NodeView[] = [];

  /** The fields with addresses. They are created with the first state. */
  private readonly addressFields: AddressFields[] = [];

  /** The rows with choices. */
  private readonly choicePlace = createElement("div", { className: "node-choices", identifier: "node-choices" });

  /** The rows about others. */
  private readonly sharingPlace = createElement("div", { className: "node-choices", identifier: "node-sharing" });

  /** The choices that the rows show, so that they are not drawn without need. */
  private shownChoices = NO_TEXT;

  /** The line about the state. */
  private readonly stateElement = createElement("p", { className: "node-state", identifier: "node-state", attributes: { role: "status" } });

  /** What the node says about its problem. */
  private readonly problemElement = createElement("p", { className: "problem-details", identifier: "node-problem" });

  /** The used part of the space. */
  private readonly spaceBar = createElement("progress", { className: "space-bar", identifier: "space-bar", attributes: { "aria-label": translate("Used space") } });

  /** The used part of the space in words. */
  private readonly spaceText = createElement("p", { className: "small-text", identifier: "space-text" });

  /** What is held for each person. */
  private readonly personList = createElement("ul", { className: "held-list", identifier: "held-list" });

  /** The place of the fields with addresses. */
  private readonly addressPlace = createElement("div", { className: "node-choices", identifier: "node-addresses" });

  /** Mistakes in the fields. */
  private readonly addressProblem = createElement("p", { className: "problem", identifier: "node-address-problem", attributes: { role: "alert" } });

  /** Deletes what is left when the node is off. */
  private readonly deleteButton = createTextButton("delete-node-data-button", translate("Delete Held Data"), () => this.askToDelete());

  /** The deposit and what it wins. */
  private readonly rewardBox: RewardBox;

  /** The whole page. */
  readonly content: readonly Node[];

  /**
   * Creates the page.
   *
   * @param context The window.
   */
  constructor(context: WindowContext) {

    // Keep the window.
    this.context = context;

    // Coins have a box of their own.
    this.rewardBox = new RewardBox(context);

    // Nothing is left before the first state.
    this.deleteButton.hidden = true;

    // The most important things stand on top.
    this.content = [
      createElement("p", { className: "paragraph", text: translate("Your node checks every block of Incordex, and keeps what you and your buddies have saved. This way, their chats have one more safe place. What others have sealed stays sealed for you too.") }),
      this.choicePlace,
      this.stateElement,
      this.problemElement,
      createElement("section", { className: "group-box", identifier: "held-group" }, [
        createElement("h2", { className: "group-title", text: translate("Held data") }),
        this.spaceBar,
        this.spaceText,
        this.personList,
        createElement("div", { className: "section-buttons", identifier: "held-buttons" }, [this.deleteButton]),
      ]),
      this.rewardBox.element,
      createElement("section", { className: "group-box", identifier: "sharing-group" }, [
        createElement("h2", { className: "group-title", text: translate("Sharing") }),
        this.sharingPlace,
        createElement("p", { className: "small-text", text: translate("Others can then fetch held data from this computer, and can find out whose data is here.") }),
      ]),
      createElement("section", { className: "group-box", identifier: "address-group" }, [
        createElement("h2", { className: "group-title", text: translate("Addresses") }),
        this.addressPlace,
        createElement("p", { className: "small-text", text: translate("Your node gets its data from a full node that serves light clients. Everything is checked, so nobody can give it wrong data. But the full node sees which data you fetch.") }),
        this.addressProblem,
        createElement("div", { className: "section-buttons", identifier: "address-buttons" }, [createTextButton("save-node-addresses-button", translate("Save Addresses"), () => this.saveAddresses())]),
      ]),
    ];
  }

  /**
   * Shows a state.
   *
   * @param node The own node.
   * @param ownName The screen name at this computer, or an empty text before the sign-on.
   * @returns Nothing.
   */
  update(node: NodeView, ownName: string): void {

    // Keep it for clicks.
    this.views.splice(NONE, this.views.length, node);

    // The rows change only when a choice has changed.
    this.drawChoices(node.settings);

    // The fields must not change while somebody types.
    this.drawAddressesOnce(node.settings);

    // The dot beside the words has the same color as in the buddy list.
    this.stateElement.dataset["color"] = chooseNodeColor(node);

    // A repetition would disturb screen readers.
    if (this.stateElement.textContent !== describeNode(node)) {

      // Say how it is.
      this.stateElement.textContent = describeNode(node);
    }

    // The node explains its problems in English.
    this.problemElement.textContent = node.settings.isSwitchedOn ? node.problemText : NO_TEXT;

    // Show the space.
    this.showSpace(node);

    // Show what is held for whom.
    this.personList.replaceChildren(...(node.settings.isSwitchedOn ? createPersonLines(node.people) : []));

    // Show the deposit.
    this.rewardBox.update(node, ownName);

    // The data stays after switching off, until somebody deletes it.
    this.deleteButton.hidden = node.settings.isSwitchedOn || !node.hasUnusedData;
  }

  /**
   * Shows how much space is used.
   *
   * @param node The own node.
   * @returns Nothing.
   */
  private showSpace(node: NodeView): void {

    // The bar counts in bytes.
    this.spaceBar.max = node.settings.spaceInMegabytes * BYTES_IN_MEGABYTE;

    // Show the used part.
    this.spaceBar.value = node.heldByteLength;

    // An empty bar says nothing.
    this.spaceBar.hidden = !node.settings.isSwitchedOn;

    // Say it in words too.
    this.spaceText.textContent = this.describeSpace(node);
  }

  /**
   * Describes how much space is used.
   *
   * @param node The own node.
   * @returns The words.
   */
  private describeSpace(node: NodeView): string {

    // Without a running node, nobody counts.
    if (!node.settings.isSwitchedOn) {

      // Tell what is still here.
      return node.hasUnusedData ? translate("What was held before is still on this computer.") : translate("Nothing is held on this computer.");
    }

    // Old data is never deleted for new data.
    return node.isSpaceUsedUp ? translate("The space is used up. New data is left out until you give your node more space.") : translate("{size} are here.", { size: describeSize(node.heldByteLength) });
  }

  /**
   * Draws the rows with choices, if one of them has changed.
   *
   * @param settings The choices.
   * @returns Nothing.
   */
  private drawChoices(settings: NodeSettings): void {

    // A text is easy to compare.
    const choiceText = JSON.stringify(settings);

    // The rows mark their buttons themselves after a click.
    if (choiceText !== this.shownChoices) {

      // Remember it.
      this.shownChoices = choiceText;

      // The switch comes first.
      this.choicePlace.replaceChildren(
        createChoiceRow("node-switch", translate("Run my own node"), createSwitchChoices(), () => (this.readSettings(settings).isSwitchedOn ? "on" : "off"), (value) => this.change({ isSwitchedOn: value === "on" })),
        createChoiceRow("node-space", translate("Space"), SPACE_CHOICES, () => String(this.readSettings(settings).spaceInMegabytes), (value) => this.change({ spaceInMegabytes: Number(value) })),
      );

      // Sharing has a box of its own, because it needs a word of warning.
      this.sharingPlace.replaceChildren(createChoiceRow("node-sharing-switch", translate("Let others fetch data here"), createSwitchChoices(), () => (this.readSettings(settings).isSharing ? "on" : "off"), (value) => this.change({ isSharing: value === "on" })));
    }
  }

  /**
   * Draws the fields with addresses, if they are not there yet.
   *
   * @param settings The choices.
   * @returns Nothing.
   */
  private drawAddressesOnce(settings: NodeSettings): void {

    // Somebody may be typing.
    if (this.addressFields.length === NONE) {

      // Create all fields.
      const fields: AddressFields = {
        host: createLabelledField({ identifier: "light-host", label: translate("Full node"), type: "text", value: settings.lightHost }),
        port: createLabelledField({ identifier: "light-port", label: translate("Port"), type: "number", value: String(settings.lightPort) }),
        sharingPort: createLabelledField({ identifier: "sharing-port", label: translate("Own port for sharing"), type: "number", value: String(settings.sharingPort) }),
      };

      // Keep them for the button.
      this.addressFields.push(fields);

      // The full node has two parts.
      this.addressPlace.replaceChildren(createElement("div", { className: "field-row" }, [fields.host.element, fields.port.element]), fields.sharingPort.element);
    }
  }

  /**
   * Reads the present choices.
   *
   * @param fallback The choices before the first state.
   * @returns The newest choices.
   */
  private readSettings(fallback: NodeSettings): NodeSettings {

    // There is at most one state.
    return this.views.reduce((_settings, view) => view.settings, fallback);
  }

  /**
   * Changes some choices.
   *
   * @param changes What is new.
   * @returns Nothing.
   */
  private change(changes: Partial<NodeSettings>): void {

    // Without a state, there is nothing to change.
    this.views.forEach((view) => this.context.sendCommand({ kind: "change-node-settings", nodeSettings: { ...view.settings, ...changes } }));
  }

  /**
   * Saves the addresses, if they make sense.
   *
   * @returns Nothing.
   */
  private saveAddresses(): void {

    // The fields exist as long as the page is visible.
    this.addressFields.forEach((fields) => this.checkAddresses(fields));
  }

  /**
   * Checks the fields, and saves them or explains the problem.
   *
   * @param fields The fields.
   * @returns Nothing.
   */
  private checkAddresses(fields: AddressFields): void {

    // Spaces come along when people copy.
    const changes = { lightHost: fields.host.input.value.trim(), lightPort: fields.port.input.valueAsNumber, sharingPort: fields.sharingPort.input.valueAsNumber };

    // The name comes first.
    const hostProblem = isHostName(changes.lightHost) ? NO_TEXT : translate("Please enter the name or the address of the full node, without spaces.");

    // Both ports follow the same rule.
    const problem = hostProblem === NO_TEXT && !(isPort(changes.lightPort) && isPort(changes.sharingPort)) ? translate("A port is a whole number between 1 and 65535.") : hostProblem;

    // Show the problem, or remove the old one.
    this.addressProblem.textContent = problem;

    // Only good addresses leave the window.
    if (problem === NO_TEXT) {

      // The node starts again with them.
      this.change(changes);

      // Confirm it.
      showToast(translate("Saved. Your node uses the new addresses now."));
    }
  }

  /**
   * Asks before the held data is deleted.
   *
   * @returns Nothing.
   */
  private askToDelete(): void {

    // The network still has everything.
    askFirst(translate("Delete everything that your node has kept on this computer? Your own chats stay, and the network still has the data."), translate("Delete"), () => this.context.sendCommand({ kind: "delete-node-data" }));
  }
}
