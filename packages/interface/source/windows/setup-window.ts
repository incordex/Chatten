/**
 * The window with all settings. Everything counts at once, except the servers, which are checked and saved together.
 */

// The protocol, the controls and the settings.
import type { ServerSettings } from "@chatten/desk-protocol";
import { findFirst } from "@incordex/primitives";
import { showToast } from "../components/boxes.ts";
import { createButtonRow, createLabelledField, createTextButton } from "../components/controls.ts";
import { createWindowFrame } from "../components/window-frame.ts";
import { createButton, createElement } from "../foundation/elements.ts";
import { translate } from "../foundation/language.ts";
import { automaticAway, changeSwitch, emptyGroups, isSwitchedOn, listDensity, messageLayout, type Preference, quietMode, soundVolume, type SwitchName } from "../foundation/preferences.ts";
import { changeTheme, readThemeChoice, type ThemeChoice } from "../foundation/theme.ts";
import type { OpenWindow, WindowContext } from "../foundation/window-context.ts";

/** The name of a page of the settings. */
type SectionName = "look" | "notifications" | "privacy" | "servers";

/** A page of the settings. */
interface Section {

  /** The name. */
  readonly name: SectionName;

  /** The word on the tab. */
  readonly label: string;

  /** Draws the page. */
  readonly createContent: (settings: ServerSettings) => readonly Node[];
}

/** One choice of a setting. */
interface Choice<Value extends string> {

  /** The value. */
  readonly value: Value;

  /** The word on the button. */
  readonly label: string;
}

/** The smallest port. */
const SMALLEST_PORT = 1;

/** The largest port. */
const LARGEST_PORT = 65_535;

/** Finds a space in the name of a computer. */
const SPACE_PATTERN = /\s/u;

/** Nothing is wrong, or nothing was typed. */
const NO_TEXT = "";

/**
 * Creates a row with a few choices, of which one is pressed.
 *
 * @param identifier The name of the setting.
 * @param label What the setting is about.
 * @param choices The choices.
 * @param readValue Reads the present choice.
 * @param changeValue Changes it.
 * @returns The row.
 */
export function createChoiceRow<Value extends string>(identifier: string, label: string, choices: readonly Choice<Value>[], readValue: () => Value, changeValue: (value: Value) => void): HTMLElement {

  // The buttons belong together.
  const choiceElement = createElement("div", { className: "choice", attributes: { role: "group", "aria-label": label, "data-setting": identifier } });

  /**
   * Draws the button of one choice.
   *
   * @param choice The choice.
   * @returns The button.
   */
  function createChoiceButton(choice: Choice<Value>): HTMLElement {

    // The present choice is pressed.
    return createButton({ className: "choice-button", text: choice.label, attributes: { "data-choice": choice.value, "aria-pressed": String(readValue() === choice.value) } }, () => {

      // It counts at once.
      changeValue(choice.value);

      // Show it.
      markChoice();
    });
  }

  /**
   * Presses the button of the present choice.
   *
   * @returns Nothing.
   */
  function markChoice(): void {

    // The buttons stay, so that the keyboard keeps its place.
    choiceElement.querySelectorAll("button").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset["choice"] === readValue())));
  }

  /**
   * Draws the buttons of all choices.
   *
   * @returns Nothing.
   */
  function drawChoices(): void {

    // Choices stay in their order.
    choiceElement.append(...choices.map(createChoiceButton));
  }

  // Draw all choices.
  drawChoices();

  // The label stands on the left.
  return createElement("div", { className: "choice-row" }, [createElement("span", { text: label }), choiceElement]);
}

/**
 * Creates the row of a setting with a few choices.
 *
 * @param identifier The name of the setting.
 * @param label What the setting is about.
 * @param preference The setting.
 * @param choices The choices.
 * @returns The row.
 */
function createPreferenceRow<Value extends string>(identifier: string, label: string, preference: Preference<Value>, choices: readonly Choice<Value>[]): HTMLElement {

  // The setting knows how to read and to change itself.
  return createChoiceRow<Value>(identifier, label, choices, preference.read, preference.change);
}

/**
 * Creates the row of a switch.
 *
 * @param switchName The switch.
 * @param label What it does.
 * @returns The row.
 */
export function createSwitchRow(switchName: SwitchName, label: string): HTMLElement {

  // A switch has two sides.
  return createChoiceRow<"on" | "off">(
    switchName,
    label,
    [
      { value: "on", label: translate("On") },
      { value: "off", label: translate("Off") },
    ],
    () => (isSwitchedOn(switchName) ? "on" : "off"),
    (value) => changeSwitch(switchName, value === "on"),
  );
}

/**
 * Draws the page about the look.
 *
 * @returns The page.
 */
function createLookSection(): readonly Node[] {

  // Everything here counts at once in all windows.
  return [
    createChoiceRow<ThemeChoice>(
      "theme",
      translate("Theme"),
      [
        { value: "system", label: translate("System") },
        { value: "light", label: translate("Light") },
        { value: "dark", label: translate("Dark") },
      ],
      readThemeChoice,
      changeTheme,
    ),
    createPreferenceRow("message-layout", translate("Messages"), messageLayout, [
      { value: "grouped", label: translate("In groups") },
      { value: "classic", label: translate("Classic lines") },
    ]),
    createPreferenceRow("list-density", translate("Buddy list"), listDensity, [
      { value: "roomy", label: translate("Roomy") },
      { value: "compact", label: translate("Compact") },
    ]),
    createPreferenceRow("empty-groups", translate("Empty groups"), emptyGroups, [
      { value: "hidden", label: translate("Hide") },
      { value: "visible", label: translate("Show") },
    ]),
  ];
}

/**
 * Draws the page about notifications.
 *
 * @returns The page.
 */
function createNotificationSection(): readonly Node[] {

  // The first two matter most.
  return [
    createSwitchRow("notifications", translate("Tell me about new messages")),
    createPreferenceRow("quiet-mode", translate("Do not disturb"), quietMode, [
      { value: "on", label: translate("On") },
      { value: "off", label: translate("Off") },
    ]),
    createPreferenceRow("sound-volume", translate("Sounds"), soundVolume, [
      { value: "off", label: translate("Off") },
      { value: "quiet", label: translate("Quiet") },
      { value: "normal", label: translate("Normal") },
      { value: "loud", label: translate("Loud") },
    ]),
    createSwitchRow("doorSounds", translate("Doors when buddies come and go")),
    createPreferenceRow("automatic-away", translate("Away by itself after"), automaticAway, [
      { value: "5", label: translate("5 min") },
      { value: "10", label: translate("10 min") },
      { value: "30", label: translate("30 min") },
      { value: "off", label: translate("Never") },
    ]),
  ];
}

/**
 * Draws the page about privacy.
 *
 * @returns The page.
 */
function createPrivacySection(): readonly Node[] {

  // Buddies see these things.
  return [createSwitchRow("typingSigns", translate("Show buddies when I type")), createSwitchRow("readSigns", translate("Show buddies when I have read"))];
}

/**
 * Tells whether a text can be the name of a computer.
 *
 * @param host The text.
 * @returns True when it is not empty and has no spaces.
 */
function isHostName(host: string): boolean {

  // The connection finds out whether the computer exists.
  return host !== NO_TEXT && !SPACE_PATTERN.test(host);
}

/**
 * Tells whether a number can be a port.
 *
 * @param port The number.
 * @returns True for whole numbers in the right range.
 */
function isPort(port: number): boolean {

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
 * Draws the page about the servers.
 *
 * @param context The window.
 * @param settings The present settings.
 * @returns The page.
 */
function createServerSection(context: WindowContext, settings: ServerSettings): readonly Node[] {

  // The IRC server.
  const ircHost = createLabelledField({ identifier: "irc-host", label: translate("Host"), type: "text", value: settings.ircHost });

  // Its port.
  const ircPort = createLabelledField({ identifier: "irc-port", label: translate("Port"), type: "number", value: String(settings.ircPort) });

  // The Incordex node.
  const nodeHost = createLabelledField({ identifier: "node-host", label: translate("Host"), type: "text", value: settings.nodeHost });

  // Its port.
  const nodePort = createLabelledField({ identifier: "node-port", label: translate("Port"), type: "number", value: String(settings.nodePort) });

  // Problems appear above the button.
  const problemElement = createElement("p", { className: "problem", identifier: "server-problem", attributes: { role: "alert" } });

  /**
   * Saves the servers when they make sense.
   *
   * @returns Nothing.
   */
  function saveServers(): void {

    // Read all fields.
    const newSettings = { ircHost: ircHost.input.value.trim(), ircPort: ircPort.input.valueAsNumber, nodeHost: nodeHost.input.value.trim(), nodePort: nodePort.input.valueAsNumber };

    // Check them.
    const problem = findServerProblem(newSettings);

    // Show the problem, or remove the old one.
    problemElement.textContent = problem;

    // Only good settings are kept.
    if (problem === NO_TEXT) {

      // Keep them.
      context.sendCommand({ kind: "change-settings", settings: newSettings });

      // Say when they count.
      showToast(translate("Saved. The servers count from the next sign-on."));
    }
  }

  // Each server has its own box.
  return [
    createElement("section", { className: "group-box", identifier: "irc-group" }, [
      createElement("h2", { className: "group-title", text: translate("IRC server: checks your password") }),
      createElement("div", { className: "field-row" }, [ircHost.element, ircPort.element]),
      createElement("p", { className: "small-text", text: translate("Usually port 6697. The connection is encrypted unless the server runs on this computer.") }),
    ]),
    createElement("section", { className: "group-box", identifier: "node-group" }, [
      createElement("h2", { className: "group-title", text: translate("Incordex node: keeps your chats") }),
      createElement("div", { className: "field-row" }, [nodeHost.element, nodePort.element]),
      createElement("p", { className: "small-text", text: translate("Best is a node of your own on this computer.") }),
    ]),
    problemElement,
    createElement("div", { className: "section-buttons", identifier: "server-buttons" }, [createTextButton("save-servers-button", translate("Save Servers"), saveServers)]),
  ];
}

/**
 * Opens the settings.
 *
 * @param context The window.
 * @returns The open window.
 */
export function openSetupWindow(context: WindowContext): OpenWindow {

  // Draw the frame.
  const frame = createWindowFrame(context, true);

  // Name the window.
  frame.changeTitle(translate("Setup"));

  // The pages in order.
  const sections: readonly Section[] = [
    { name: "look", label: translate("Look"), createContent: createLookSection },
    { name: "notifications", label: translate("Notifications"), createContent: createNotificationSection },
    { name: "privacy", label: translate("Privacy"), createContent: createPrivacySection },
    { name: "servers", label: translate("Servers"), createContent: (settings) => createServerSection(context, settings) },
  ];

  // The open page.
  const sectionElement = createElement("div", { className: "section-page", identifier: "section-page", attributes: { role: "tabpanel" } });

  // The tabs on the left.
  const tabList = createElement("div", { className: "section-tabs", identifier: "section-tabs", attributes: { role: "tablist", "aria-label": translate("Setup") } });

  /**
   * Marks the tab of the open page.
   *
   * @param sectionName The page.
   * @returns Nothing.
   */
  function markTab(sectionName: SectionName): void {

    // Only one tab is marked.
    tabList.querySelectorAll("button").forEach((tab) => tab.setAttribute("aria-selected", String(tab.dataset["section"] === sectionName)));
  }

  /**
   * Shows a page.
   *
   * @param section The page.
   * @param settings The present settings of the servers.
   * @returns Nothing.
   */
  function showSection(section: Section, settings: ServerSettings): void {

    // Mark its tab.
    markTab(section.name);

    // Draw the page.
    sectionElement.replaceChildren(...section.createContent(settings));
  }

  /**
   * Creates the tab of a page.
   *
   * @param section The page.
   * @param settings The present settings of the servers.
   * @returns The tab.
   */
  function createTab(section: Section, settings: ServerSettings): HTMLElement {

    // One click opens the page.
    return createButton({ className: "section-tab", text: section.label, attributes: { role: "tab", "data-section": section.name } }, () => showSection(section, settings));
  }

  /**
   * Draws all tabs.
   *
   * @param settings The present settings of the servers.
   * @returns Nothing.
   */
  function drawTabs(settings: ServerSettings): void {

    // Pages stay in their order.
    tabList.replaceChildren(...sections.map((section) => createTab(section, settings)));
  }

  // The window is drawn once, so that nothing disappears while somebody types.
  let isDrawn = false;

  // Wait for the settings of the servers.
  return {
    handleEvent: (event) => {

      // Everything else is not important here.
      if (event.kind !== "snapshot" || isDrawn) {

        // Ignore the event.
        return;
      }

      // Draw only once.
      isDrawn = true;

      // Draw all tabs.
      drawTabs(event.snapshot.settings);

      // Put both parts beside each other.
      frame.replaceContent([
        createElement("div", { className: "section-layout", identifier: "section-layout" }, [tabList, sectionElement]),
        createButtonRow([createTextButton("close-setup-button", translate("Close"), context.closeWindow)]),
      ]);

      // Before the sign-on, people come for the servers.
      const firstSection = findFirst(sections, (section) => section.name === (event.snapshot.phase === "signed-off" ? "servers" : "look"));

      // Both pages exist.
      if (firstSection.isPresent) {

        // Open it.
        showSection(firstSection.value, event.snapshot.settings);
      }
    },
  };
}
