/**
 * The window with all settings. Everything counts at once, except the servers, which are checked and saved together.
 */

// The protocol, the controls and the settings.
import type { ConnectionView, ServerSettings, ServersTestedEvent } from "@chatten/desk-protocol";
import { findFirst } from "@incordex/primitives";
import { showToast } from "../components/boxes.ts";
import { createConnectionReport } from "../components/connection-status.ts";
import { createButtonRow, createTextButton } from "../components/controls.ts";
import { createServerForm, type ServerForm } from "../components/server-form.ts";
import { createWindowFrame } from "../components/window-frame.ts";
import { createButton, createElement } from "../foundation/elements.ts";
import { ALL_LANGUAGES, LANGUAGE_NAMES, translate } from "../foundation/language.ts";
import { accentColor, automaticAway, changeSwitch, chatWindows, colorSet, emptyGroups, isSwitchedOn, keepingAwake, language, listAtEdge, listDensity, listInFront, messageLayout, type Preference, quietTime, soundVolume, stayingOn, type SwitchName, textSize } from "../foundation/preferences.ts";
import { endStaying } from "../foundation/staying-on.ts";
import { changeTheme, readThemeChoice, type ThemeChoice } from "../foundation/theme.ts";
import type { OpenWindow, WindowContext } from "../foundation/window-context.ts";
import { readLastScreenName } from "./sign-on-view.ts";

/** The main colors with their names. */
const ACCENTS = [
  { value: "blue", label: "Blue", color: "#2563eb" },
  { value: "teal", label: "Teal", color: "#0f766e" },
  { value: "violet", label: "Violet", color: "#7c3aed" },
  { value: "rose", label: "Rose", color: "#be185d" },
  { value: "orange", label: "Orange", color: "#b84a0a" },
  { value: "graphite", label: "Graphite", color: "#475569" },
] as const;

/** The name of a page of the settings. */
type SectionName = "general" | "look" | "notifications" | "privacy" | "connection" | "servers";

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
 * Lists the two sides of a switch.
 *
 * @returns The choices.
 */
function createSwitchChoices(): readonly Choice<"on" | "off">[] {

  // The words are the same everywhere.
  return [
    { value: "on", label: translate("On") },
    { value: "off", label: translate("Off") },
  ];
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
    createSwitchChoices(),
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
    createAccentRow(),
    createPreferenceRow("color-set", translate("Style"), colorSet, [
      { value: "modern", label: translate("Modern") },
      { value: "nineties", label: translate("1998") },
      { value: "wheat", label: translate("Wheat") },
      { value: "plum", label: translate("Plum") },
    ]),
    createPreferenceRow("text-size", translate("Size"), textSize, [
      { value: "small", label: translate("Small") },
      { value: "normal", label: translate("Normal") },
      { value: "large", label: translate("Large") },
      { value: "huge", label: translate("Very large") },
    ]),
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
    createPreferenceRow("quiet-mode", translate("Do not disturb"), quietTime, createSwitchChoices()),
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
 * Creates the round buttons with the main colors.
 *
 * @param rowElement The place of the buttons.
 * @returns The buttons.
 */
function createAccentButtons(rowElement: HTMLElement): readonly HTMLElement[] {

  // The colors have names for people who cannot tell them apart.
  return ACCENTS.map(({ value, label, color }) =>
    createButton({ className: "accent-field", hint: translate(label), attributes: { "data-accent-choice": value, "aria-label": translate(label), "aria-pressed": String(accentColor.read() === value), style: `background:${color}` } }, () => {

      // It counts at once.
      accentColor.change(value);

      // Mark the new color.
      markAccent(rowElement);
    }),
  );
}

/**
 * Marks the button of the present color.
 *
 * @param rowElement The place of the buttons.
 * @returns Nothing.
 */
function markAccent(rowElement: HTMLElement): void {

  // The buttons stay, so that the keyboard keeps its place.
  rowElement.querySelectorAll("button").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset["accentChoice"] === accentColor.read())));
}

/**
 * Creates the row with the main colors.
 *
 * @returns The row.
 */
function createAccentRow(): HTMLElement {

  // The buttons belong together.
  const rowElement = createElement("div", { className: "accent-row", identifier: "accent-row", attributes: { role: "group", "aria-label": translate("Color") } });

  // Draw them.
  rowElement.append(...createAccentButtons(rowElement));

  // The label stands on the left.
  return createElement("div", { className: "choice-row" }, [createElement("span", { text: translate("Color") }), rowElement]);
}

/**
 * Creates the switch that starts Chatten together with the computer. Only the system knows its position.
 *
 * @param context The window.
 * @returns The switch in a list. The list is empty where it cannot work.
 */
function createStartRow(context: WindowContext): readonly HTMLElement[] {

  // The preview cannot start itself.
  if (!context.canStartItself) {

    // Leave the switch out.
    return [];
  }

  // The answer of the system comes a moment later.
  let isStarting = false;

  // The switch waits for the answer.
  const place = createElement("div", { identifier: "start-row" });

  /**
   * Draws the switch.
   *
   * @returns Nothing.
   */
  function drawRow(): void {

    // A switch has two sides.
    place.replaceChildren(
      createChoiceRow<"on" | "off">("self-start", translate("Start with the computer"), createSwitchChoices(), () => (isStarting ? "on" : "off"), (value) => {

        // Show the choice at once.
        isStarting = value === "on";

        // The system can refuse it.
        context.changeSelfStart(isStarting).catch((failure: unknown) => showToast(String(failure)));
      }),
    );
  }

  // Ask the system.
  context
    .readSelfStart()
    .then((isOn) => {

      // Remember the answer.
      isStarting = isOn;

      // Show it.
      drawRow();
    })
    .catch(drawRow);

  // The place is there from the start.
  return [place];
}

/**
 * Creates the switch that ends the stay.
 *
 * @param context The window.
 * @returns The switch in a list. The list is empty where it cannot work.
 */
function createStayingRow(context: WindowContext): readonly HTMLElement[] {

  // The preview has no safe store.
  return context.canKeepPasswords
    ? [
        createChoiceRow<"on" | "off">("staying-on", translate("Stay signed on"), createSwitchChoices(), stayingOn.read, (value) => {

          // The password is only known at the sign-on.
          if (value === "on") {

            // The box below the password has the same setting.
            stayingOn.change("on");

            // Say what is missing.
            showToast(translate("Chatten keeps your password at the next sign-on."));
          } else {

            // Forget it now.
            endStaying(context, readLastScreenName());
          }
        }),
      ]
    : [];
}

/**
 * Creates the switch that keeps the computer awake.
 *
 * @param context The window.
 * @returns The switch in a list. The list is empty where it cannot work.
 */
function createWakefulnessRow(context: WindowContext): readonly HTMLElement[] {

  // The main window hears about the change.
  return context.canKeepAwake ? [createPreferenceRow("keep-awake", translate("Keep this computer awake while I am signed on"), keepingAwake, createSwitchChoices())] : [];
}

/**
 * Lists the languages for the choice.
 *
 * @returns The options in order.
 */
function createLanguageOptions(): readonly HTMLElement[] {

  // Each language has its own name.
  return ALL_LANGUAGES.map((languageName) => createElement("option", { text: LANGUAGE_NAMES[languageName], attributes: { value: languageName } }));
}

/**
 * Creates the choice of the language. Texts that are on the screen already do not change, so all windows load their pages again.
 *
 * @param context The window.
 * @returns The row.
 */
function createLanguageRow(context: WindowContext): HTMLElement {

  // More languages can come, so this is a list and no row of buttons.
  const languageSelect = createElement("select", { className: "text-field", identifier: "language-choice", attributes: { name: "language-choice", "aria-label": translate("Language") } }, [
    createElement("option", { text: translate("System"), attributes: { value: "system" } }),
    ...createLanguageOptions(),
  ]);

  // Show the present choice.
  languageSelect.value = language.read();

  // Every window has to load its page again.
  languageSelect.addEventListener("change", () => {

    // Look for the choice.
    const wantedLanguage = findFirst(["system", ...ALL_LANGUAGES] as const, (languageName) => languageName === languageSelect.value);

    // The list contains only known languages.
    if (wantedLanguage.isPresent) {

      // The pages read it.
      language.change(wantedLanguage.value);

      // Begin with the new words. The connection goes on, and the desk keeps texts that nobody has sent yet.
      context.reloadWindows();
    }
  });

  // The label stands on the left.
  return createElement("div", { className: "choice-row" }, [createElement("label", { text: translate("Language"), attributes: { for: "language-choice" } }), languageSelect]);
}

/**
 * Draws the page about the program.
 *
 * @param context The window.
 * @returns The page.
 */
function createGeneralSection(context: WindowContext): readonly Node[] {

  // Some rows depend on the system.
  return [
    createLanguageRow(context),
    ...createStayingRow(context),
    ...createStartRow(context),
    ...createWakefulnessRow(context),
    createPreferenceRow("chat-windows", translate("Chats"), chatWindows, [
      { value: "separate", label: translate("Own windows") },
      { value: "tabs", label: translate("Tabs") },
    ]),
    createPreferenceRow("list-in-front", translate("Keep the buddy list in front"), listInFront, createSwitchChoices()),
    createPreferenceRow("list-at-edge", translate("Let the buddy list stick to the edge"), listAtEdge, createSwitchChoices()),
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
    { name: "general", label: translate("General"), createContent: () => createGeneralSection(context) },
    { name: "look", label: translate("Look"), createContent: createLookSection },
    { name: "notifications", label: translate("Notifications"), createContent: createNotificationSection },
    { name: "privacy", label: translate("Privacy"), createContent: createPrivacySection },
    { name: "connection", label: translate("Connection"), createContent: () => [connectionReport] },
    { name: "servers", label: translate("Servers"), createContent: (settings) => showServers(settings) },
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

  // The report about the connection has a page of its own.
  const connectionReport = createElement("section", { className: "group-box connection-report", identifier: "connection-report" });

  // The fields of the servers, when their page is open. The list has at most one element.
  let serverForms: readonly ServerForm[] = [];

  /**
   * Draws the page about the servers.
   *
   * @param settings The present settings.
   * @returns The page.
   */
  function showServers(settings: ServerSettings): readonly Node[] {

    // The first start has the same fields.
    const form = createServerForm(context, settings);

    // The results of the test appear there.
    serverForms = [form];

    // Two buttons belong to the fields.
    return [
      ...form.content,
      createElement("div", { className: "section-buttons", identifier: "server-buttons" }, [
        form.testButton,
        createTextButton("save-servers-button", translate("Save Servers"), () => {

          // Wrong fields are not kept.
          if (form.save()) {

            // Say when they count.
            showToast(translate("Saved. The servers count from the next sign-on."));
          }
        }),
      ]),
    ];
  }

  /**
   * Shows whether the servers answer.
   *
   * @param testEvent The results.
   * @returns Nothing.
   */
  function showResults(testEvent: ServersTestedEvent): void {

    // The page can be closed already.
    serverForms.forEach((form) => form.showResults(testEvent));
  }

  /**
   * Shows how the connection is.
   *
   * @param connection The connection.
   * @returns Nothing.
   */
  function showConnection(connection: ConnectionView): void {

    // The place is only visible on its page.
    connectionReport.replaceChildren(createElement("h2", { className: "group-title", text: translate("Connection") }), ...createConnectionReport(connection));
  }

  // The window is drawn once, so that nothing disappears while somebody types.
  let isDrawn = false;

  // Wait for the settings of the servers.
  return {
    handleEvent: (event) => {

      // Somebody has tried the servers.
      if (event.kind === "servers-tested") {

        // Show how it went.
        showResults(event);
      }

      // The connection can change at any time.
      if (event.kind === "snapshot") {

        // Show it.
        showConnection(event.snapshot.connection);
      }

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
      const firstSection = findFirst(sections, (section) => section.name === (event.snapshot.phase === "signed-off" ? "servers" : "general"));

      // Both pages exist.
      if (firstSection.isPresent) {

        // Open it.
        showSection(firstSection.value, event.snapshot.settings);
      }
    },
  };
}
