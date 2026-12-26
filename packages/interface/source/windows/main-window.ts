/**
 * The main window. It shows the sign-on first and the buddy list afterwards.
 */

// The views of the window.
import { translate } from "../foundation/language.ts";
import type { DeskEvent, DeskPhase, DeskSnapshot, MessageArrivedEvent } from "@chatten/desk-protocol";
import { ABSENT, createPresent, type Optional } from "@incordex/primitives";
import { showMessageBox } from "../components/boxes.ts";
import { createWindowFrame, type WindowFrame } from "../components/window-frame.ts";
import { playChime } from "../foundation/sounds.ts";
import { changeSwitch, isSwitchedOn } from "../foundation/preferences.ts";
import type { CloseDecision } from "../foundation/program-host.ts";
import type { OpenWindow, WindowContext } from "../foundation/window-context.ts";
import { type BuddyListView, createBuddyListView } from "./buddy-list-view.ts";
import { createKeyChoiceView, createProgressView } from "./progress-view.ts";
import { createRegisterView } from "./register-view.ts";
import { createSignOnView } from "./sign-on-view.ts";

/** Nothing went wrong. */
const NO_PROBLEM = "";

/** Explains where the window goes. */
const TRAY_TEXT =
  'Chatten keeps running, so that messages can reach you. The kitten in the tray brings this window back, and so does starting Chatten again. "Quit Chatten" in the first menu ends the program.';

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

  /** Whether the person wants a new name. */
  private isRegistering = false;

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
        if (event.isNewKey) {

          // The words are the only way back.
          this.context.openWindow({ view: "recovery-words", screenName: "" });
        }
        break;
      case "conversation":
      case "notice":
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
      showMessageBox(translate(TRAY_TEXT), () => {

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
      this.context.notifyPerson("Chatten", translate("{name} has sent you a message.", { name: event.spelledName }));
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
      this.frame.changeTitle(translate("{name}'s Buddy List", { name: snapshot.self.screenName }));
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
    const nextView = `${snapshot.phase}/${snapshot.problem}/${snapshot.hasLockedKey}/${this.isRegistering}`;

    // The same view would only lose what was typed.
    if (nextView !== this.shownView) {

      // Remember the view.
      this.shownView = nextView;

      // Name the window.
      this.frame.changeTitle(translate("Sign On"));

      // Put the view into the window.
      this.frame.replaceContent(this.createSignOnContent(snapshot));
    }
  }

  /**
   * Changes between the sign-on and the form for a new name.
   *
   * @param isRegistering Whether the person wants a new name.
   * @returns Nothing.
   */
  private changeRegistration(isRegistering: boolean): void {

    // Remember the choice, because the form comes back after a problem.
    this.isRegistering = isRegistering;

    // The last state is still right, but its problem belongs to the other form.
    if (this.newestSnapshot.isPresent) {

      // Draw the other view.
      this.showSignOnViews({ ...this.newestSnapshot.value, problem: NO_PROBLEM });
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
        return this.isRegistering
          ? createRegisterView(this.context, snapshot, () => this.changeRegistration(false))
          : createSignOnView(this.context, snapshot, () => this.changeRegistration(true), showMessageBox);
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
