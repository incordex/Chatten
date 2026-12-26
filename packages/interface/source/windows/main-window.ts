/**
 * The main window. It shows the sign-on first and the buddy list afterwards.
 */

// The views of the window.
import { translate } from "../foundation/language.ts";
import type { BuddyOnlineEvent, BuddyView, Chime, DeskEvent, DeskPhase, DeskSnapshot, MessageArrivedEvent, ServersTestedEvent } from "@chatten/desk-protocol";
import { NO_PROBLEM } from "@chatten/foundation";
import { ABSENT, createPresent, type Optional } from "@incordex/primitives";
import { showMessageBox, showToast } from "../components/boxes.ts";
import type { ServerForm } from "../components/server-form.ts";
import { createWindowFrame, type WindowFrame } from "../components/window-frame.ts";
import { playChime } from "../foundation/sounds.ts";
import { watchIdleness } from "../foundation/idleness.ts";
import { changeQuietTime, changeSwitch, followPreferences, isQuietNow, isSwitchedOn, keepingAwake, listInFront, stayingOn } from "../foundation/preferences.ts";
import type { CloseDecision, TrayEntry } from "../foundation/program-host.ts";
import { endStaying, NO_PASSWORD, readKeptPassword, startStaying } from "../foundation/staying-on.ts";
import type { OpenWindow, WindowContext } from "../foundation/window-context.ts";
import { type BuddyListView, createBuddyListView } from "./buddy-list-view.ts";
import { createKeyChoiceView, createProgressView } from "./progress-view.ts";
import { createRegisterView, NO_ACCOUNT, type NewAccount } from "./register-view.ts";
import { createSignOnView, readLastScreenName } from "./sign-on-view.ts";
import { createWelcomeView } from "./welcome-view.ts";

/** The name above notifications. */
const PROGRAM_NAME = "Chatten";

/** The number of new messages at the start. */
const NOTHING = 0;

/** The person is here. */
const NOT_AWAY = "";

/** What buddies read when nobody was at the computer for a while. */
const AUTOMATIC_AWAY_TEXT = "I am away from my computer right now.";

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

/** A page before the sign-on. */
type Entrance = "welcome" | "register" | "sign-on";

/** What the person has typed to sign on. */
interface SignOnAttempt {

  /** The screen name. */
  readonly screenName: string;

  /** The password. */
  readonly password: string;

  /** Whether the person wants to stay signed on. */
  readonly isStaying: boolean;
}

/** Shows the main window. */
class MainWindow implements OpenWindow {

  /** The number on the icons. */
  private shownUnreadCount = NOTHING;

  /** The away message that was set because nobody was at the computer, or an empty text. */
  private automaticAwayText = NOT_AWAY;

  /** The page before the sign-on that the person has chosen. */
  private entrance: Entrance = readLastScreenName() === NOT_AWAY ? "welcome" : "sign-on";

  /** Whether this is the first start of all. */
  private isFirstStart = readLastScreenName() === NOT_AWAY;

  /** The problem that belongs to a page which the person has left. */
  private dismissedProblem = NOT_AWAY;

  /** What the person has typed, until the sign-on is over. */
  private attempt: Optional<SignOnAttempt> = ABSENT;

  /** The new account that the server has not confirmed yet. */
  private newAccount: NewAccount = NO_ACCOUNT;

  /** The fields of the first page, which show whether the servers answer. The list has at most one element. */
  private serverForms: readonly ServerForm[] = [];

  /** The window. */
  private readonly context: WindowContext;

  /** The frame. */
  private readonly frame: WindowFrame;

  /** The buddy list, as long as the person is online. The list has at most one element. */
  private buddyLists: readonly BuddyListView[] = [];

  /** The newest state. */
  private newestSnapshot: Optional<DeskSnapshot> = ABSENT;

  /** The first state after the page has loaded. */
  private readonly firstSnapshot = Promise.withResolvers<DeskSnapshot>();

  /** Whether the computer is kept awake. */
  private isKeptAwake = false;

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

    // Setup can put the list in front of everything.
    followPreferences(() => context.keepInFront(listInFront.read() === "on"));

    // Setup can keep the computer awake.
    followPreferences(() => this.updateWakefulness());

    // The usual keys lead to the most important places.
    document.addEventListener("keydown", (keyboardEvent) => this.handleKey(keyboardEvent));

    // Perhaps nobody has to type a password. The window appears in any case.
    this.start().catch(() => context.revealWindow(true));

    // A closed buddy list does not end the program.
    context.stayInTray((isInTray) => this.decideClosing(isInTray), this.listTrayEntries());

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
      case "desk-lost":

        // Nothing works without the desk.
        showMessageBox(translate("Chatten has a problem and has to stop. Please start it again. Your messages are safe."), this.context.quitProgram);
        break;
      case "connection-lost":
        this.announceLostConnection();
        break;
      case "buddy-online":
        this.announceBuddy(event);
        break;
      case "room-opened":

        // The person has asked for it.
        this.context.openWindow({ view: "conversation", screenName: event.screenName });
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
      case "servers-tested":
        this.showTestResults(event);
        break;
      case "chat-wanted":
      case "file-priced":
      case "photo-loaded":
      case "conversation":
      case "notice":
      case "typing":
      case "pictures":
        break;
    }
  }

  /**
   * Shows the window, and signs on when the system keeps the password.
   *
   * @returns A promise that resolves when the window is ready.
   */
  private async start(): Promise<void> {

    // The computer can have started Chatten.
    const isQuiet = await this.context.wasStartedQuietly();

    // The name is always known.
    const screenName = readLastScreenName();

    // The password only sometimes.
    const password = await readKeptPassword(this.context, screenName);

    // Without a password, the person has to see the window.
    this.context.revealWindow(!isQuiet || password === NO_PASSWORD);

    // The page can load again in the middle of a visit, for example with another language.
    const { phase } = await this.firstSnapshot.promise;

    // With a password, nobody has to do anything.
    if (password !== NO_PASSWORD && phase === "signed-off") {

      // It stays in the store.
      this.signOn({ screenName, password, isStaying: true }, !isQuiet);
    }
  }

  /**
   * Signs on.
   *
   * @param attempt What the person has typed.
   * @param isByHand Whether the person has started this, and not the computer.
   * @returns Nothing.
   */
  private signOn(attempt: SignOnAttempt, isByHand = true): void {

    // A later problem must not ask for the password again.
    this.attempt = createPresent(attempt);

    // Ask the doorman.
    this.context.sendCommand({ kind: "sign-on", screenName: attempt.screenName, password: attempt.password, isRegistration: false, isByHand });
  }

  /**
   * Asks the server for a new name.
   *
   * @param account What the person has typed.
   * @returns Nothing.
   */
  private register(account: NewAccount): void {

    // A name that is taken is no reason to type the password again.
    this.newAccount = account;

    // The answer comes with the next state.
    this.context.sendCommand({ kind: "sign-on", screenName: account.screenName, password: account.password, isRegistration: true, isByHand: true });
  }

  /**
   * Makes the key of a new account.
   *
   * @param snapshot The state.
   * @returns Nothing.
   */
  private finishRegistration(snapshot: DeskSnapshot): void {

    // Everything before that is still open.
    if (this.newAccount === NO_ACCOUNT || snapshot.phase === "signed-off" || snapshot.phase === "signing-on") {

      // Keep what was typed.
      return;
    }

    // The server knows the name now.
    this.newAccount = NO_ACCOUNT;

    // A name that is a second old has no older chats to bring back.
    if (snapshot.phase === "choosing-key" && !snapshot.hasLockedKey) {

      // So there is nothing to ask.
      this.context.sendCommand({ kind: "create-key" });
    }
  }

  /**
   * Goes on after an attempt to sign on.
   *
   * @param snapshot The state.
   * @returns Nothing.
   */
  private finishAttempt(snapshot: DeskSnapshot): void {

    // The person can have used another way.
    if (!this.attempt.isPresent) {

      // Nothing has to be finished.
      return;
    }

    // Take it out of the optional.
    const attempt = this.attempt.value;

    // The password was right.
    if (hasBuddyList(snapshot.phase)) {

      // Forget it here.
      this.attempt = ABSENT;

      // The store can keep it.
      this.keepPassword(attempt);
    }

    // The server refused it. While the server is only out of reach, the desk goes on trying.
    if (snapshot.phase === "signed-off" && snapshot.problem.text !== NOT_AWAY) {

      // The person has to type again.
      this.attempt = ABSENT;

      // The window can be hidden after a quiet start.
      this.context.openWindow({ view: "main", screenName: NOT_AWAY });
    }
  }

  /**
   * Puts the password into the safe store, when the person wants that.
   *
   * @param attempt What the person has typed.
   * @returns Nothing.
   */
  private keepPassword(attempt: SignOnAttempt): void {

    // An old password has to go.
    if (!attempt.isStaying) {

      // Remove it.
      endStaying(this.context, attempt.screenName);

      // Nothing else is kept.
      return;
    }

    // Whoever has chosen it before has seen the offer.
    const isNew = stayingOn.read() === "off";

    // The system decides whether that works.
    startStaying(this.context, attempt.screenName, attempt.password)
      .then((isKept) => {

        // Do not promise something that will not happen.
        if (!isKept) {

          // The next start asks for the password.
          showToast(translate("This system cannot keep your password. Please type it at the next start."));
        }

        // Both belong together.
        return isKept && isNew ? this.offerSelfStart() : Promise.resolve();
      })
      .catch((failure: unknown) => console.error(failure));
  }

  /**
   * Shows whether the servers answer.
   *
   * @param event The results.
   * @returns Nothing.
   */
  private showTestResults(event: ServersTestedEvent): void {

    // Only the first page has the fields.
    this.serverForms.forEach((form) => form.showResults(event));
  }

  /**
   * Reacts to keys that count everywhere in the window.
   *
   * @param keyboardEvent The key.
   * @returns Nothing.
   */
  private handleKey(keyboardEvent: KeyboardEvent): void {

    // Both keys are usual, depending on the system.
    const isCommand = keyboardEvent.ctrlKey || keyboardEvent.metaKey;

    // This key opens the settings in most programs.
    if (isCommand && keyboardEvent.key === ",") {

      // Open them.
      this.context.openWindow({ view: "setup", screenName: NOT_AWAY });
    }

    // The buddy list knows some more.
    if (isCommand) {

      // Pass the key on.
      this.passKey(keyboardEvent);
    }
  }

  /**
   * Passes a key on to the buddy list.
   *
   * @param keyboardEvent The key.
   * @returns Nothing.
   */
  private passKey(keyboardEvent: KeyboardEvent): void {

    // There is at most one.
    this.buddyLists.forEach((buddyList) => buddyList.handleKey(keyboardEvent));
  }

  /**
   * Decides what happens when somebody closes the buddy list.
   *
   * @param isInTray Whether there is an icon that brings the window back.
   * @returns The decision.
   */
  private decideClosing(isInTray: boolean): CloseDecision {

    // Before the sign-on, nothing can arrive.
    if (!this.newestSnapshot.isPresent || !hasBuddyList(this.newestSnapshot.value.phase)) {

      // End the program.
      return "close";
    }

    // Some systems have no tray.
    if (!isInTray) {

      // The task bar brings the window back.
      return "minimize";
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
    changeQuietTime(quietChoice);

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
   * Tells that the server has been away for a long time.
   *
   * @returns Nothing.
   */
  private announceLostConnection(): void {

    // The line in the list says the same, so only somebody who looks elsewhere needs this.
    if (isSwitchedOn("notifications") && !isQuietNow()) {

      // Chatten goes on trying.
      this.context.notifyPerson(PROGRAM_NAME, translate("Chatten has had no connection for some minutes. It keeps trying."), NOT_AWAY);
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
    if (event.isMuted || isQuietNow()) {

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
      this.context.notifyPerson(PROGRAM_NAME, translate(event.isRequest ? "{name} is not on your list and wants to talk to you." : event.isRoom ? "There is something new in {name}." : "{name} has sent you a message.", { name: event.spelledName }), event.screenName);
    }
  }

  /**
   * Keeps the computer awake while somebody is signed on, if they want that.
   *
   * @returns Nothing.
   */
  private updateWakefulness(): void {

    // During a gap, the computer has to stay awake too.
    const isNeeded = keepingAwake.read() === "on" && this.newestSnapshot.isPresent && hasBuddyList(this.newestSnapshot.value.phase);

    // The system needs to hear it once.
    if (isNeeded !== this.isKeptAwake) {

      // Remember it.
      this.isKeptAwake = isNeeded;

      // Tell the system.
      this.context.keepAwake(isNeeded);
    }
  }

  /**
   * Offers to start Chatten together with the computer, because that belongs to staying signed on.
   *
   * @returns A promise that resolves after the offer.
   */
  private async offerSelfStart(): Promise<void> {

    // Some people have it already.
    if (this.context.canStartItself && !(await this.context.readSelfStart())) {

      // One click is enough.
      showToast(translate("Chatten can also start together with the computer."), translate("Turn On"), () => {

        // The switch in Setup shows the same.
        this.context.changeSelfStart(true).catch((failure: unknown) => console.error(failure));
      });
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

    // Only the first one counts here.
    this.firstSnapshot.resolve(snapshot);

    // A sleeping computer is not online.
    this.updateWakefulness();

    // The password was right or wrong.
    this.finishAttempt(snapshot);

    // A new name needs a key.
    this.finishRegistration(snapshot);

    // The icons show what is new.
    this.showUnreadCount(countUnread(snapshot.buddies));

    // A forgotten problem can happen again later.
    if (snapshot.problem.text !== this.dismissedProblem) {

      // Show it then.
      this.dismissedProblem = NOT_AWAY;
    }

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

      // Somebody who signs off has a name already.
      this.entrance = "sign-on";

      // The first start is over.
      this.isFirstStart = false;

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

    // The desk needs a moment to forget a problem.
    if (snapshot.problem.text === this.dismissedProblem && this.dismissedProblem !== NOT_AWAY) {

      // Show the page without it.
      this.showSignOnViews({ ...snapshot, problem: NO_PROBLEM });

      // Nothing else has to be shown.
      return;
    }

    // Describe the view.
    const nextView = `${snapshot.phase}/${snapshot.problem.text}/${snapshot.hasLockedKey}/${this.entrance}`;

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
   * Shows another page before the sign-on.
   *
   * @param entrance The page.
   * @returns Nothing.
   */
  private changeEntrance(entrance: Entrance): void {

    // Remember the choice, because the page comes back after a problem.
    this.entrance = entrance;

    // An older name must never get a new key by itself.
    this.newAccount = NO_ACCOUNT;

    // The last state is still right, but its problem belongs to the other form.
    if (this.newestSnapshot.isPresent) {

      // Do not show it again.
      this.dismissedProblem = this.newestSnapshot.value.problem.text;

      // The desk forgets it too.
      this.context.sendCommand({ kind: "sign-off" });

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
        return this.createEntrance(snapshot);
    }
  }

  /**
   * Draws the chosen page before the sign-on.
   *
   * @param snapshot The state.
   * @returns The content of the window.
   */
  private createEntrance(snapshot: DeskSnapshot): readonly Node[] {

    // The fields of the servers are only on the first page.
    this.serverForms = [];

    // Each page leads to the others.
    switch (this.entrance) {
      case "welcome":
        return this.createWelcome(snapshot);
      case "register":
        return createRegisterView(snapshot, {
          typedAccount: this.newAccount,
          register: (account) => this.register(account),
          goBack: () => this.changeEntrance(this.isFirstStart ? "welcome" : "sign-on"),
          isGuided: this.isFirstStart,
        });
      case "sign-on":
        return createSignOnView(this.context, snapshot, {
          password: this.attempt.isPresent ? this.attempt.value.password : NO_PASSWORD,
          signOn: (screenName, password, isStaying) => this.signOn({ screenName, password, isStaying }),
          showRegistration: () => this.changeEntrance("register"),
          showMessage: showMessageBox,
        });
    }
  }

  /**
   * Draws the first page of the first start.
   *
   * @param snapshot The state.
   * @returns The content of the window.
   */
  private createWelcome(snapshot: DeskSnapshot): readonly Node[] {

    // Two ways lead on.
    const { content, form } = createWelcomeView(this.context, snapshot, { createName: () => this.changeEntrance("register"), useName: () => this.changeEntrance("sign-on") });

    // The results of the test appear there.
    this.serverForms = [form];

    // Show the page.
    return content;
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
