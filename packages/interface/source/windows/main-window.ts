/**
 * The main window. It shows the sign-on first and the buddy list afterwards.
 */

// The views of the window.
import { translate } from "../foundation/language.ts";
import type { BuddyOnlineEvent, BuddyView, Chime, DeskEvent, DeskPhase, DeskSnapshot, MessageArrivedEvent } from "@chatten/desk-protocol";
import { ABSENT, createPresent, type Optional } from "@incordex/primitives";
import { showMessageBox, showToast } from "../components/boxes.ts";
import { createWindowFrame, type WindowFrame } from "../components/window-frame.ts";
import { playChime } from "../foundation/sounds.ts";
import { watchIdleness } from "../foundation/idleness.ts";
import { changeSwitch, isSwitchedOn, quietMode } from "../foundation/preferences.ts";
import type { CloseDecision, TrayEntry } from "../foundation/program-host.ts";
import type { OpenWindow, WindowContext } from "../foundation/window-context.ts";
import { type BuddyListView, createBuddyListView } from "./buddy-list-view.ts";
import { createKeyChoiceView, createProgressView } from "./progress-view.ts";
import { createRegisterView } from "./register-view.ts";
import { createSignOnView } from "./sign-on-view.ts";

/** The name above notifications. */
const PROGRAM_NAME = "Chatten";

/** The number of new messages at the start. */
const NOTHING = 0;

/** The person is here. */
const NOT_AWAY = "";

/** What buddies read when nobody was at the computer for a while. */
const AUTOMATIC_AWAY_TEXT = "I am away from my computer right now.";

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

/**
 * Counts the new messages of all buddies.
 *
 * @param buddies The buddies.
 * @returns The number. Quiet buddies do not count.
 */
function countUnread(buddies: readonly BuddyView[]): number {

  // Nobody wants to be disturbed by quiet buddies.
  return buddies.reduce((unreadCount, buddy) => unreadCount + (buddy.isMuted ? NOTHING : buddy.unreadCount), NOTHING);
}

/** Shows the main window. */
class MainWindow implements OpenWindow {

  /** The number on the icons. */
  private shownUnreadCount = NOTHING;

  /** The away message that was set because nobody was at the computer, or an empty text. */
  private automaticAwayText = NOT_AWAY;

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
    context.stayInTray(() => this.decideClosing(), this.listTrayEntries());

    // A click on a notification leads to the chat.
    context.followNotifications((screenName) => this.openAfterClick(screenName));

    // Nobody at the computer means away.
    watchIdleness(context.readIdleSeconds, () => this.leaveByItself(), () => this.returnByItself());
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
        this.playSound(event.chime);
        break;
      case "buddy-online":
        this.announceBuddy(event);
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
   * Lists the own lines in the menu of the tray.
   *
   * @returns The lines.
   */
  private listTrayEntries(): readonly TrayEntry[] {

    // The status can change without opening a window.
    return [
      { label: translate("Online"), handleClick: () => this.changeStatus(NOT_AWAY, "off") },
      { label: translate("Away"), handleClick: () => this.changeStatus(translate(AUTOMATIC_AWAY_TEXT), "off") },
      { label: translate("Do Not Disturb"), handleClick: () => this.changeStatus(NOT_AWAY, "on") },
    ];
  }

  /**
   * Changes the own status from the tray.
   *
   * @param awayText The away message, or an empty text.
   * @param quietChoice Whether Chatten has to be quiet.
   * @returns Nothing.
   */
  private changeStatus(awayText: string, quietChoice: "on" | "off"): void {

    // All windows look there.
    quietMode.change(quietChoice);

    // Buddies see this part.
    this.context.sendCommand({ kind: "set-away", awayText });
  }

  /**
   * Notes that nobody was at the computer for a while.
   *
   * @returns Nothing.
   */
  private leaveByItself(): void {

    // Do not replace the words of the person.
    if (this.newestSnapshot.isPresent && this.newestSnapshot.value.phase === "online" && this.newestSnapshot.value.self.awayText === NOT_AWAY) {

      // Remember who did it.
      this.automaticAwayText = translate(AUTOMATIC_AWAY_TEXT);

      // Tell all buddies.
      this.context.sendCommand({ kind: "set-away", awayText: this.automaticAwayText });
    }
  }

  /**
   * Notes that somebody is at the computer again.
   *
   * @returns Nothing.
   */
  private returnByItself(): void {

    // The person can have written another message in the meantime.
    if (this.automaticAwayText !== NOT_AWAY && this.newestSnapshot.isPresent && this.newestSnapshot.value.self.awayText === this.automaticAwayText) {

      // Tell all buddies.
      this.context.sendCommand({ kind: "set-away", awayText: NOT_AWAY });
    }

    // The next time starts from the beginning.
    this.automaticAwayText = NOT_AWAY;
  }

  /**
   * Opens what belongs to a notification.
   *
   * @param screenName The buddy, or an empty text.
   * @returns Nothing.
   */
  private openAfterClick(screenName: string): void {

    // Some notifications belong to nobody.
    this.context.openWindow(screenName === NOT_AWAY ? { view: "main", screenName: NOT_AWAY } : { view: "conversation", screenName });
  }

  /**
   * Plays a sound, unless the person has turned it off.
   *
   * @param chime The sound.
   * @returns Nothing.
   */
  private playSound(chime: Chime): void {

    // Doors have a switch of their own.
    const isDoor = chime === "door-open" || chime === "door-close";

    // The volume is decided later.
    if (!isDoor || isSwitchedOn("doorSounds")) {

      // Play it.
      playChime(chime);
    }
  }

  /**
   * Tells that somebody has come for whom the person waits.
   *
   * @param event The event with the buddy.
   * @returns Nothing.
   */
  private announceBuddy(event: BuddyOnlineEvent): void {

    // The same words stand in both places.
    const text = translate("{name} is online now.", { name: event.spelledName });

    // Somebody in front of the list can write at once.
    showToast(text, translate("Write"), () => this.openAfterClick(event.screenName));

    // Everybody else gets a notification. The person has asked for it, so it also comes in quiet times.
    this.context.notifyPerson(PROGRAM_NAME, text, event.screenName);
  }

  /**
   * Shows on the icons how many messages are new.
   *
   * @param unreadCount The number.
   * @returns Nothing.
   */
  private showUnreadCount(unreadCount: number): void {

    // Drawing icons takes a moment.
    if (unreadCount !== this.shownUnreadCount) {

      // Remember the number.
      this.shownUnreadCount = unreadCount;

      // Draw it.
      this.context.showUnreadCount(unreadCount);
    }
  }

  /**
   * Announces a message.
   *
   * @param event The event with the buddy who wrote.
   * @returns Nothing.
   */
  private announceMessage(event: MessageArrivedEvent): void {

    // The number in the list is enough for quiet buddies and quiet times.
    if (event.isMuted || quietMode.read() === "on") {

      // Do nothing else.
      return;
    }

    // Strangers wait in the list until the person accepts them.
    if (!event.isRequest) {

      // Do not take the keyboard away from somebody who is writing.
      this.context.openQuietly({ view: "conversation", screenName: event.screenName });
    }

    // Some people want no notifications.
    if (isSwitchedOn("notifications")) {

      // The host knows whether the person looks at Chatten already.
      this.context.notifyPerson(PROGRAM_NAME, translate(event.isRequest ? "{name} is not on your list and wants to talk to you." : "{name} has sent you a message.", { name: event.spelledName }), event.screenName);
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

    // The icons show what is new.
    this.showUnreadCount(countUnread(snapshot.buddies));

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
