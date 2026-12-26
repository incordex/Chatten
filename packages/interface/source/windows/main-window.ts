/**
 * The main window. It shows the sign-on first and the buddy list afterwards.
 */

// The views of the window.
import type { DeskEvent, DeskPhase, DeskSnapshot, MessageArrivedEvent } from "@chatten/desk-protocol";
import { ABSENT, createPresent, type Optional } from "@incordex/primitives";
import { showMessageBox } from "../components/controls.ts";
import { createWindowFrame, type WindowFrame } from "../components/window-frame.ts";
import { playChime } from "../foundation/sounds.ts";
import { changeSwitch, isSwitchedOn } from "../foundation/preferences.ts";
import type { CloseDecision } from "../foundation/program-host.ts";
import type { OpenWindow, WindowContext } from "../foundation/window-context.ts";
import { type BuddyListView, createBuddyListView } from "./buddy-list-view.ts";
import { createKeyChoiceView, createProgressView } from "./progress-view.ts";
import { createSignOnView } from "./sign-on-view.ts";

/** Explains where the window goes. */
const TRAY_TEXT =
  'Chatten keeps running, so that messages can reach you. The kitten in the tray brings this window back, and so does starting Chatten again. "Quit Chatten" in the first menu ends the program.';

/** What a notification says. The words of the message stay in Chatten, because others may see the screen. */
const ARRIVAL_TEXT = "has sent you a message.";

/**
 * Tells whether the buddy list is shown.
 *
 * @param phase Where the person stands.
 * @returns True while messages can arrive.
 */
function hasBuddyList(phase: DeskPhase): boolean {

  // A lost connection comes back by itself.
  return phase === "online" || phase === "reconnecting";
}

/** Shows the main window. */
class MainWindow implements OpenWindow {

  /** The window. */
  private readonly context: WindowContext;

  /** The frame. */
  private readonly frame: WindowFrame;

  /** The buddy list, as long as the person is online. The list has at most one element. */
  private buddyLists: readonly BuddyListView[] = [];

  /** The newest state. */
  private newestSnapshot: Optional<DeskSnapshot> = ABSENT;

  /** Describes the view that is shown, so that typed text survives an update. */
  private shownView = "";

  /**
   * Opens the window.
   *
   * @param context The window.
   */
  constructor(context: WindowContext) {

    // Keep the window.
    this.context = context;

    // Draw the frame.
    this.frame = createWindowFrame(context, false);

    // A closed buddy list does not end the program.
    context.stayInTray(() => this.decideClosing());
  }

  /**
   * Receives an event of the desk.
   *
   * @param event The event.
   * @returns Nothing.
   */
  handleEvent(event: DeskEvent): void {

    // Each event has its own consequence.
    switch (event.kind) {
      case "snapshot":
        this.showSnapshot(event.snapshot);
        break;
      case "chime":
        playChime(event.chime);
        break;
      case "message-arrived":
        this.announceMessage(event);
        break;
      case "recovery-words":
        this.context.openWindow({ view: "recovery-words", screenName: "" });
        break;
      case "notice":
        showMessageBox(event.text);
        break;
      case "conversation":
      case "typing":
      case "pictures":
        break;
    }
  }

  /**
   * Decides what happens when somebody closes the buddy list.
   *
   * @returns The decision.
   */
  private decideClosing(): CloseDecision {

    // Before the sign-on, nothing can arrive.
    if (!this.newestSnapshot.isPresent || !hasBuddyList(this.newestSnapshot.value.phase)) {

      // End the program.
      return "close";
    }

    // Everybody gets the explanation once.
    if (isSwitchedOn("trayExplanation")) {

      // Explain first, and hide the window afterwards.
      showMessageBox(TRAY_TEXT, () => {

        // Do not explain it again.
        changeSwitch("trayExplanation", false);

        // Hide the window.
        this.context.hideWindow();
      });

      // The person reads.
      return "wait";
    }

    // The tray brings the window back.
    return "hide";
  }

  /**
   * Announces a message.
   *
   * @param event The event with the buddy who wrote.
   * @returns Nothing.
   */
  private announceMessage(event: MessageArrivedEvent): void {

    // Do not take the keyboard away from somebody who is writing.
    this.context.openQuietly({ view: "conversation", screenName: event.screenName });

    // Some people want their peace.
    if (isSwitchedOn("notifications")) {

      // The host knows whether the person looks at Chatten already.
      this.context.notifyPerson("Chatten", `${event.spelledName} ${ARRIVAL_TEXT}`);
    }
  }

  /**
   * Shows a state.
   *
   * @param snapshot The state.
   * @returns Nothing.
   */
  private showSnapshot(snapshot: DeskSnapshot): void {

    // Notifications and the tray need it later.
    this.newestSnapshot = createPresent(snapshot);

    // Two phases show the buddy list.
    if (hasBuddyList(snapshot.phase)) {

      // Update the list.
      this.showBuddyList(snapshot);
    } else {

      // The list belongs to the last visit.
      this.buddyLists = [];

      // Show one of the other views.
      this.showSignOnViews(snapshot);
    }
  }

  /**
   * Shows the buddy list.
   *
   * @param snapshot The state.
   * @returns Nothing.
   */
  private showBuddyList(snapshot: DeskSnapshot): void {

    // Use the list that is shown, or draw a new one.
    const [buddyList = createBuddyListView(this.context, snapshot, showMessageBox)] = this.buddyLists;

    // A new list needs a place.
    if (!this.buddyLists.includes(buddyList)) {

      // Remember the list.
      this.buddyLists = [buddyList];

      // The other views are gone.
      this.shownView = snapshot.phase;

      // Put it into the window.
      this.frame.replaceContent(buddyList.content);

      // Name the window.
      this.frame.changeTitle(`${snapshot.self.screenName}'s Buddy List`);
    }

    // Show the state.
    buddyList.update(snapshot);
  }

  /**
   * Shows one of the views before the buddy list.
   *
   * @param snapshot The state.
   * @returns Nothing.
   */
  private showSignOnViews(snapshot: DeskSnapshot): void {

    // Describe the view.
    const nextView = `${snapshot.phase}/${snapshot.problem}/${snapshot.hasLockedKey}`;

    // The same view would only lose what was typed.
    if (nextView !== this.shownView) {

      // Remember the view.
      this.shownView = nextView;

      // Name the window.
      this.frame.changeTitle("Sign On");

      // Put the view into the window.
      this.frame.replaceContent(this.createSignOnContent(snapshot));
    }
  }

  /**
   * Draws one of the views before the buddy list.
   *
   * @param snapshot The state.
   * @returns The content of the window.
   */
  private createSignOnContent(snapshot: DeskSnapshot): readonly Node[] {

    // Each phase has its own view.
    switch (snapshot.phase) {
      case "signing-on":
        return createProgressView(this.context, snapshot);
      case "choosing-key":
        return createKeyChoiceView(this.context, snapshot);
      default:
        return createSignOnView(this.context, snapshot, showMessageBox);
    }
  }
}

/**
 * Opens the main window.
 *
 * @param context The window.
 * @returns The open window.
 */
export function openMainWindow(context: WindowContext): OpenWindow {

  // The object remembers the current view.
  return new MainWindow(context);
}
