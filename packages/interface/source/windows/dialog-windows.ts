/**
 * The small windows with a few controls and an "OK" button.
 */

// The controls and the state.
import type { BuddyView, DeskEvent, DeskSnapshot } from "@chatten/desk-protocol";
import { createButtonRow, createCopyButton, createLabelledField, createParagraph, createTextButton, showMessageBox } from "../components/controls.ts";
import { createPortrait } from "../components/portrait.ts";
import { createWindowFrame } from "../components/window-frame.ts";
import { createButton, createElement } from "../foundation/elements.ts";
import { changeSwitch, isSwitchedOn, type SwitchName } from "../foundation/preferences.ts";
import { changeTheme, readThemeChoice, type ThemeChoice } from "../foundation/theme.ts";
import { findBuddy, type OpenWindow, type WindowContext } from "../foundation/window-context.ts";
import { describeArchive } from "./buddy-list-view.ts";

/** Nothing is written. */
const NO_TEXT = "";

/** The group for a new buddy. */
const FIRST_GROUP = "Buddies";

/** The most characters of an away message or a profile. */
const MAXIMUM_STATUS_LENGTH = "400";

/** The ready-made away messages. */
const AWAY_MESSAGES: readonly string[] = [
  "I am away from my computer right now.",
  "brb",
  "Out to lunch. Leave a message, it will still be there in a hundred years.",
  "Working. Or at least looking like it.",
  "~*~ sleeping ~*~ zzz",
];

/** Explains the recovery words. */
const RECOVERY_TEXT =
  "Write these 24 words on paper, in this order. They bring back your buddies and all your chats on any computer. Whoever has them can read everything, and nobody can replace them when they are lost.";

/** Explains postage. */
const POSTAGE_TEXT = "Incordex keeps every chat forever, and each page costs a tiny stamp. Send coins to this address, or let your own node mine for it:";

/** What a dialog does with the state. */
type SnapshotHandler = (snapshot: DeskSnapshot) => void;

/**
 * Opens a dialog that only looks at the state.
 *
 * @param handleSnapshot What the dialog does with the state.
 * @returns The open window.
 */
function createDialog(handleSnapshot: SnapshotHandler): OpenWindow {

  // Other events belong to other windows.
  return {
    handleEvent: (event: DeskEvent) => {

      // Pass only the state on.
      if (event.kind === "snapshot") {

        // Let the dialog decide.
        handleSnapshot(event.snapshot);
      }
    },
  };
}

/**
 * Lets a dialog draw its content only once, so that typed text is not lost.
 *
 * @param drawContent Draws the content.
 * @returns The handler for the state.
 */
function drawOnce(drawContent: SnapshotHandler): SnapshotHandler {

  // Nothing is drawn yet.
  let isDrawn = false;

  // Look at the first state only.
  return (snapshot) => {

    // Ignore later states.
    if (!isDrawn) {

      // Remember the drawing.
      isDrawn = true;

      // Draw.
      drawContent(snapshot);
    }
  };
}

/**
 * Creates a large text field.
 *
 * @param identifier The unique name.
 * @param label The explanation.
 * @param value The text in the field.
 * @returns The field.
 */
function createTextArea(identifier: string, label: string, value: string): HTMLTextAreaElement {

  // The text grows downwards.
  const textArea = createElement("textarea", { className: "text-area growing", identifier, attributes: { name: identifier, "aria-label": label, maxlength: MAXIMUM_STATUS_LENGTH } });

  // Set the start value.
  textArea.value = value;

  // Return the finished field.
  return textArea;
}

/**
 * Creates the entries of a list from texts.
 *
 * @param texts The texts.
 * @returns The entries.
 */
function createOptions(texts: readonly string[]): readonly HTMLElement[] {

  // The text is also the value.
  return texts.map((text) => createElement("option", { text, attributes: { value: text } }));
}

/**
 * Opens the window for the away message.
 *
 * @param context The window.
 * @returns The open window.
 */
export function openAwayWindow(context: WindowContext): OpenWindow {

  // Draw the frame.
  const frame = createWindowFrame(context, true);

  // Name the window.
  frame.changeTitle("Edit Away Message");

  // Draw the content once.
  return createDialog(
    drawOnce(() => {

      // Offer something to start with.
      const messageSelect = createElement("select", { className: "text-field", identifier: "away-choice", attributes: { name: "away-choice" } }, createOptions(AWAY_MESSAGES));

      // The text can be changed.
      const textArea = createTextArea("away-text", "Away message", messageSelect.value);

      // Use the chosen text.
      messageSelect.addEventListener("change", () => {

        // Replace the text.
        textArea.value = messageSelect.value;
      });

      // Combine everything.
      frame.replaceContent([
        createElement("div", { className: "field-group" }, [createElement("label", { text: "Choose a message", attributes: { for: "away-choice" } }), messageSelect]),
        textArea,
        createButtonRow([
          createTextButton("away-button", "I'm Away", () => {

            // An empty text would mean that the person is back.
            context.sendCommand({ kind: "set-away", awayText: textArea.value.trim() || messageSelect.value });

            // Nothing else to do here.
            context.closeWindow();
          }),
          createTextButton("cancel-button", "Cancel", context.closeWindow),
        ]),
      ]);
    }),
  );
}

/**
 * Opens the window for the profile.
 *
 * @param context The window.
 * @returns The open window.
 */
export function openProfileWindow(context: WindowContext): OpenWindow {

  // Draw the frame.
  const frame = createWindowFrame(context, true);

  // Name the window.
  frame.changeTitle("Edit Profile");

  // Draw the content once.
  return createDialog(
    drawOnce((snapshot) => {

      // Start with the current text.
      const textArea = createTextArea("profile-text", "Profile", snapshot.self.profileText);

      // Combine everything.
      frame.replaceContent([
        createParagraph("Song lyrics, quotes, shout-outs. Your buddies see this in your Buddy Info."),
        textArea,
        createButtonRow([
          createTextButton("save-button", "OK", () => {

            // Tell all buddies.
            context.sendCommand({ kind: "set-profile", profileText: textArea.value.trim() });

            // Nothing else to do here.
            context.closeWindow();
          }),
          createTextButton("cancel-button", "Cancel", context.closeWindow),
        ]),
      ]);
    }),
  );
}

/**
 * Opens the window for a new buddy.
 *
 * @param context The window.
 * @returns The open window.
 */
export function openAddBuddyWindow(context: WindowContext): OpenWindow {

  // Draw the frame.
  const frame = createWindowFrame(context, true);

  // Name the window.
  frame.changeTitle("Add a Buddy");

  // Draw the content once.
  return createDialog(
    drawOnce((snapshot) => {

      // The name can be known already.
      const nameField = createLabelledField({ identifier: "buddy-name", label: "Screen name", type: "text", value: context.screenName });

      // A new group is as easy as a new word.
      const groupField = createLabelledField({ identifier: "group-name", label: "Group (choose one or type a new one)", type: "text", value: FIRST_GROUP });

      // Offer the known groups.
      groupField.input.setAttribute("list", "group-names");

      // Combine everything.
      frame.replaceContent([
        nameField.element,
        groupField.element,
        createElement("datalist", { identifier: "group-names" }, createOptions(snapshot.groupNames)),
        createButtonRow([
          createTextButton("add-button", "Add", () => {

            // The desk checks the name.
            context.sendCommand({ kind: "add-buddy", screenName: nameField.input.value.trim(), groupName: groupField.input.value.trim() || FIRST_GROUP });

            // Nothing else to do here.
            context.closeWindow();
          }),
          createTextButton("cancel-button", "Cancel", context.closeWindow),
        ]),
      ]);

      // Start to write at once.
      nameField.input.focus();
    }),
  );
}

/**
 * Creates one button for a theme.
 *
 * @param choice The theme.
 * @param label The name for people.
 * @param showChoice Is called after a click.
 * @returns The button.
 */
function createThemeButton(choice: ThemeChoice, label: string, showChoice: () => void): HTMLElement {

  // The chosen button stays down.
  return createButton({ className: "choice-button", text: label, attributes: { "data-theme-choice": choice, "aria-pressed": String(readThemeChoice() === choice) } }, () => {

    // All windows change at once.
    changeTheme(choice);

    // Press the right button.
    showChoice();
  });
}

/**
 * Creates the choice between the themes. It counts at once.
 *
 * @returns The row.
 */
function createThemeRow(): HTMLElement {

  // The buttons look like one control.
  const choiceElement = createElement("div", { className: "choice", identifier: "theme-choice", attributes: { role: "group", "aria-label": "Theme" } });

  /**
   * Draws the buttons.
   *
   * @returns Nothing.
   */
  function showChoice(): void {

    // The current choice is read each time.
    choiceElement.replaceChildren(createThemeButton("system", "System", showChoice), createThemeButton("light", "Light", showChoice), createThemeButton("dark", "Dark", showChoice));
  }

  // Draw them for the first time.
  showChoice();

  // The name stands in front.
  return createElement("div", { className: "choice-row" }, [createElement("span", { text: "Theme" }), choiceElement]);
}

/**
 * Creates one side of a switch.
 *
 * @param switchName The switch.
 * @param isOn The position that the button stands for.
 * @param showSwitch Is called after a click.
 * @returns The button.
 */
function createSwitchButton(switchName: SwitchName, isOn: boolean, showSwitch: () => void): HTMLElement {

  // The current side stays down.
  return createButton({ className: "choice-button", text: isOn ? "On" : "Off", attributes: { "data-switch-side": isOn ? "on" : "off", "aria-pressed": String(isSwitchedOn(switchName) === isOn) } }, () => {

    // The next use of the switch counts.
    changeSwitch(switchName, isOn);

    // Press the right button.
    showSwitch();
  });
}

/**
 * Creates a row with a switch. It counts at once.
 *
 * @param switchName The switch.
 * @param label The explanation.
 * @returns The row.
 */
function createSwitchRow(switchName: SwitchName, label: string): HTMLElement {

  // Both sides look like one control.
  const choiceElement = createElement("div", { className: "choice", attributes: { role: "group", "aria-label": label, "data-switch": switchName } });

  /**
   * Draws both sides.
   *
   * @returns Nothing.
   */
  function showSwitch(): void {

    // The current position is read each time.
    choiceElement.replaceChildren(createSwitchButton(switchName, true, showSwitch), createSwitchButton(switchName, false, showSwitch));
  }

  // Draw them for the first time.
  showSwitch();

  // The explanation stands in front.
  return createElement("div", { className: "choice-row" }, [createElement("span", { text: label }), choiceElement]);
}

/**
 * Opens the window for the servers.
 *
 * @param context The window.
 * @returns The open window.
 */
export function openSetupWindow(context: WindowContext): OpenWindow {

  // Draw the frame.
  const frame = createWindowFrame(context, true);

  // Name the window.
  frame.changeTitle("Setup");

  // Draw the content once.
  return createDialog(
    drawOnce(({ settings }) => {

      // The doorman.
      const ircHost = createLabelledField({ identifier: "irc-host", label: "Host", type: "text", value: settings.ircHost });

      // The port of the doorman.
      const ircPort = createLabelledField({ identifier: "irc-port", label: "Port", type: "number", value: String(settings.ircPort) });

      // The archive.
      const nodeHost = createLabelledField({ identifier: "node-host", label: "Host", type: "text", value: settings.nodeHost });

      // The port of the archive.
      const nodePort = createLabelledField({ identifier: "node-port", label: "Port", type: "number", value: String(settings.nodePort) });

      // Combine everything.
      frame.replaceContent([
        createThemeRow(),
        createSwitchRow("typingSigns", "Show buddies when I type"),
        createSwitchRow("notifications", "Tell me about new messages"),
        createElement("section", { className: "group-box", identifier: "irc-group" }, [
          createElement("h2", { className: "group-title", text: "IRC server: checks your password" }),
          createElement("div", { className: "field-row" }, [ircHost.element, ircPort.element]),
          createElement("p", { className: "small-text", text: "Usually port 6697. The connection is encrypted unless the server runs on this computer." }),
        ]),
        createElement("section", { className: "group-box", identifier: "node-group" }, [
          createElement("h2", { className: "group-title", text: "Incordex node: keeps your chats" }),
          createElement("div", { className: "field-row" }, [nodeHost.element, nodePort.element]),
          createElement("p", { className: "small-text", text: "Best is a node of your own on this computer. Changes count from the next sign-on." }),
        ]),
        createButtonRow([
          createTextButton("save-button", "OK", () => {

            // Keep the settings.
            context.sendCommand({
              kind: "change-settings",
              settings: { ircHost: ircHost.input.value.trim(), ircPort: ircPort.input.valueAsNumber, nodeHost: nodeHost.input.value.trim(), nodePort: nodePort.input.valueAsNumber },
            });

            // Nothing else to do here.
            context.closeWindow();
          }),
          createTextButton("cancel-button", "Cancel", context.closeWindow),
        ]),
      ]);
    }),
  );
}

/**
 * Creates a numbered entry for each word.
 *
 * @param recoveryWords The words.
 * @returns The entries.
 */
function createWordElements(recoveryWords: string): readonly HTMLElement[] {

  // The list counts on its own.
  return recoveryWords.split(" ").map((word, position) => createElement("li", { text: word, attributes: { "data-position": String(position) } }));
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
  frame.changeTitle("Your Recovery Words");

  // Ask for the words.
  context.sendCommand({ kind: "reveal-words" });

  /**
   * Closes the window, and explains postage to somebody who has none.
   *
   * @returns Nothing.
   */
  function finish(): void {

    // Keep the words first. The coins come next.
    if (isPostageMissing) {

      // Explain how to save chats.
      context.replaceWindow({ view: "saving", screenName: NO_TEXT });
    } else {

      // Nothing else to do here.
      context.closeWindow();
    }
  }

  // The first state tells more.
  let isPostageMissing = false;

  // Wait for them.
  return {
    handleEvent: (event) => {

      // The state tells whether there are coins.
      if (event.kind === "snapshot") {

        // Remember it for the button.
        isPostageMissing = event.snapshot.archive.state === "needs-postage";
      }

      // Other events do not matter.
      if (event.kind === "recovery-words") {

        // Show the words.
        frame.replaceContent([
          createParagraph(RECOVERY_TEXT),
          createElement("ol", { className: "word-list", identifier: "word-list" }, createWordElements(event.recoveryWords)),
          createButtonRow([createTextButton("done-button", "I wrote them down", finish)]),
        ]);
      }
    },
  };
}

/**
 * Creates one line of facts.
 *
 * @param label The name of the fact.
 * @param value The fact.
 * @returns The elements of the line.
 */
function createFact(label: string, value: string): readonly HTMLElement[] {

  // The style sheet puts both into one line.
  return [createElement("dt", { text: label }), createElement("dd", { text: value })];
}

/**
 * Draws the facts about a buddy.
 *
 * @param context The window.
 * @param buddy The buddy.
 * @returns The content of the window.
 */
function createBuddyInfo(context: WindowContext, buddy: BuddyView): readonly Node[] {

  // The button appears only when there is something to decide.
  const keyControls = buddy.hasNewKey
    ? [
        createParagraph(`${buddy.screenName} now uses a different key. This happens after starting over without recovery words, and it also happens when somebody else took the name. Compare the new number on the phone: ${buddy.newSafetyNumber}`),
        createTextButton("trust-button", "Trust the new key", () => context.sendCommand({ kind: "trust-new-key", screenName: context.screenName })),
      ]
    : [];

  // Combine everything.
  return [
    createElement("div", { className: "info-head", identifier: "info-head" }, [createPortrait(buddy.screenName, buddy.pictureName, "large-portrait"), createElement("dl", { className: "facts", identifier: "buddy-facts" }, [
      ...createFact("Screen name", buddy.screenName),
      ...createFact("Status", buddy.presence),
      ...createFact("Warning level", `${buddy.warningLevel}%`),
      ...createFact("Safety number", buddy.safetyNumber || "Known after your first meeting online"),
    ])]),
    ...keyControls,
    createElement("div", { className: "profile-text", identifier: "profile-text", text: buddy.awayText || buddy.profileText || "No information. Everybody shows a profile only while they are online." }),
    createElement("p", { className: "small-text", text: "Read the safety number to each other on the phone. If both windows show the same digits, nobody is listening." }),
    createButtonRow([createTextButton("close-info-button", "Close", context.closeWindow)]),
  ];
}

/**
 * Opens the window with the facts about a buddy.
 *
 * @param context The window.
 * @returns The open window.
 */
export function openBuddyInfoWindow(context: WindowContext): OpenWindow {

  // Draw the frame.
  const frame = createWindowFrame(context, true);

  // Name the window.
  frame.changeTitle(`Buddy Info: ${context.screenName}`);

  // Nothing can be typed here, so every state is drawn.
  return createDialog((snapshot) => {

    // Find the buddy.
    const buddy = findBuddy(snapshot, context.screenName);

    // Somebody unknown has no facts.
    frame.replaceContent(buddy.isPresent ? createBuddyInfo(context, buddy.value) : [createParagraph("Nothing is known about this person.")]);
  });
}

/**
 * Draws the controls for giving coins to a buddy.
 *
 * @param context The window.
 * @returns The controls. The list is empty when the window belongs to no buddy.
 */
function createGiftControls(context: WindowContext): readonly Node[] {

  // The window also opens without a buddy.
  if (context.screenName === NO_TEXT) {

    // Nobody can receive anything.
    return [];
  }

  // The desk checks the amount.
  const amountField = createLabelledField({ identifier: "gift-amount", label: "Amount in coins", type: "text", value: "1" });

  // One coin is enough for a very long friendship.
  return [
    createElement("section", { className: "group-box", identifier: "gift-group" }, [
      createElement("h2", { className: "group-title", text: `A gift for ${context.screenName}` }),
      createElement("div", { className: "field-row" }, [
        amountField.element,
        createTextButton("gift-button", "Send Postage", () => context.sendCommand({ kind: "send-postage", screenName: context.screenName, amountText: amountField.input.value })),
      ]),
    ]),
  ];
}

/**
 * Opens the window about Incordex and its coins.
 *
 * @param context The window.
 * @returns The open window.
 */
export function openPostageWindow(context: WindowContext): OpenWindow {

  // Draw the frame.
  const frame = createWindowFrame(context, true);

  // Name the window.
  frame.changeTitle("Postage");

  // The facts change with every block.
  const factsElement = createElement("dl", { className: "facts", identifier: "postage-facts" });

  // The address stays the same.
  const addressElement = createElement("output", { className: "address", identifier: "wallet-address" });

  // Put everything into the window.
  frame.replaceContent([
    factsElement,
    createParagraph(POSTAGE_TEXT),
    addressElement,
    ...createGiftControls(context),
    createButtonRow([
      createCopyButton(addressElement, showMessageBox),
      createTextButton("close-postage-button", "Close", context.closeWindow),
    ]),
  ]);

  // Show every state.
  return createDialog(({ archive }) => {

    // Show the address.
    addressElement.value = archive.walletAddress;

    // Show the facts.
    factsElement.replaceChildren(...createFact("Incordex", describeArchive(archive)), ...createFact("Your coins", archive.balanceText), ...createFact("Newest block", String(archive.blockHeight)));
  });
}
