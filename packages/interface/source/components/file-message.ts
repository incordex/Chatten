/**
 * Photos and files inside of a chat.
 */

// The events, the facts in a message, and the small helpers.
import type { MessageView, PhotoLoadedEvent } from "@chatten/desk-protocol";
import { type FileFacts, readFileFacts } from "@chatten/messages";
import { lookUp } from "@incordex/primitives";
import { takeFirst } from "../foundation/element-lists.ts";
import { createButton, createDrawing, createElement } from "../foundation/elements.ts";
import { describeSize } from "../foundation/file-reader.ts";
import { translate } from "../foundation/language.ts";
import { openBox } from "./boxes.ts";
import { createButtonRow, createTextButton } from "./controls.ts";
import { FILE_DRAWING } from "./drawings.ts";

/** What photos and files can ask for. */
export interface FileActions {

  /** Asks the desk for a photo. */
  readonly loadPhoto: (identifier: string) => void;

  /** Saves a file in the downloads. */
  readonly saveFile: (identifier: string, facts: FileFacts) => void;

  /** Tells whether photos appear without a question. Strangers have to wait. */
  readonly areWelcome: () => boolean;
}

/** The pause before a photo is asked for again. A block takes at least that long. */
const RETRY_PAUSE_IN_MILLISECONDS = 5_000;

/** The largest width of a photo in a chat. */
const SHOWN_WIDTH = 260;

/** The largest height of a photo in a chat. */
const SHOWN_HEIGHT = 240;

/** A small photo is not made larger. */
const FULL_SIZE = 1;

/** Shows photos and files, and remembers what was loaded. */
export class FileShelf {

  /** The addresses of the loaded photos, by message. */
  private readonly addresses = new Map<string, string>();

  /** What the shelf can ask for. */
  private readonly actions: FileActions;

  /** The place where the messages are drawn. */
  private readonly container: HTMLElement;

  /**
   * Creates an empty shelf.
   *
   * @param container The place where the messages are drawn.
   * @param actions What the shelf can ask for.
   */
  constructor(container: HTMLElement, actions: FileActions) {

    // Keep the place.
    this.container = container;

    // Keep the actions.
    this.actions = actions;
  }

  /**
   * Draws the photo or the file of a message.
   *
   * @param view The message.
   * @returns The elements. They are empty when the message has no file that makes sense.
   */
  createContent(view: MessageView): readonly HTMLElement[] {

    // Read what the message says.
    const facts = readFileFacts(view.message);

    // Something that cannot be read is explained by the caller.
    if (!facts.isPresent) {

      // Draw nothing.
      return [];
    }

    // Photos appear in the chat, and everything else can be saved.
    return [facts.value.isPhoto ? this.createPhoto(view, facts.value) : this.createFile(view, facts.value)];
  }

  /**
   * Draws a file.
   *
   * @param view The message.
   * @param facts What the message says about the file.
   * @returns The element.
   */
  private createFile(view: MessageView, facts: FileFacts): HTMLElement {

    // Chatten never opens a file.
    return createElement("span", { className: "file-card" }, [
      createDrawing(FILE_DRAWING, "file-picture"),
      createElement("span", { className: "file-words" }, [createElement("span", { className: "file-name", text: facts.name, hint: facts.name }), createElement("span", { className: "file-size", text: describeSize(facts.byteLength) })]),
      createButton({ className: "text-button file-button", text: translate("Save") }, () => this.actions.saveFile(view.message.identifier, facts)),
    ]);
  }

  /**
   * Draws the frame of a photo. It has the right size from the start, so that nothing jumps later.
   *
   * @param view The message.
   * @param facts What the message says about the photo.
   * @returns The element.
   */
  private createPhoto(view: MessageView, facts: FileFacts): HTMLElement {

    // Read the name of the message.
    const { identifier } = view.message;

    // Both sides change in the same way.
    const scale = Math.min(FULL_SIZE, SHOWN_WIDTH / facts.width, SHOWN_HEIGHT / facts.height);

    // The frame opens the photo.
    const frame = createButton({ className: "photo-frame", hint: facts.name, attributes: { "data-photo": identifier, "aria-label": translate("Photo: {name}", { name: facts.name }) } }, () => this.openPhoto(identifier, facts), [
      createElement("span", { className: "photo-hint", text: this.actions.areWelcome() ? translate("Photo on its way...") : translate("Show photo") }),
    ]);

    // Keep the place.
    frame.style.width = `${Math.round(facts.width * scale)}px`;

    // The web view computes the height.
    frame.style.aspectRatio = `${facts.width} / ${facts.height}`;

    // Many photos were loaded before.
    const address = lookUp(this.addresses, identifier);

    // Show it at once, or ask for it.
    if (address.isPresent) {

      // Put it into the frame.
      this.fillFrame(frame, address.value);
    } else if (this.actions.areWelcome()) {

      // The desk looks on this computer first.
      this.actions.loadPhoto(identifier);
    }

    // Return the frame.
    return frame;
  }

  /**
   * Puts a photo into its frame.
   *
   * @param frame The frame.
   * @param address The address of the photo.
   * @returns Nothing.
   */
  private fillFrame(frame: Element, address: string): void {

    // The button has a name already.
    frame.replaceChildren(createElement("img", { className: "photo", attributes: { src: address, alt: "", draggable: "false" } }));
  }

  /**
   * Receives a photo.
   *
   * @param event The answer of the desk.
   * @returns Nothing.
   */
  showPhoto(event: PhotoLoadedEvent): void {

    // The photo can belong to another window.
    const frame = takeFirst(this.container.querySelectorAll(`[data-photo="${CSS.escape(event.identifier)}"]`));

    // Nothing has to be done then.
    if (!frame.isPresent || this.addresses.has(event.identifier)) {

      // Leave everything as it is.
      return;
    }

    // Every answer needs something else.
    switch (event.outcome) {
      case "shown":
        this.addresses.set(event.identifier, event.pictureAddress);
        this.fillFrame(frame.value, event.pictureAddress);
        break;
      case "refused":
        frame.value.replaceChildren(createElement("span", { className: "photo-hint", text: translate("This is not the photo that the message has promised.") }));
        break;
      case "late":
        window.setTimeout(() => this.askAgain(event.identifier), RETRY_PAUSE_IN_MILLISECONDS);
        break;
    }
  }

  /**
   * Asks for a late photo again.
   *
   * @param identifier The message with the photo.
   * @returns Nothing.
   */
  private askAgain(identifier: string): void {

    // The chat can be closed in the meantime.
    if (this.container.isConnected) {

      // The next block may have brought it.
      this.actions.loadPhoto(identifier);
    }
  }

  /**
   * Shows a photo as large as the window.
   *
   * @param identifier The message with the photo.
   * @param facts What the message says about the photo.
   * @returns Nothing.
   */
  private openPhoto(identifier: string, facts: FileFacts): void {

    // Look for the photo.
    const address = lookUp(this.addresses, identifier);

    // The photo of a stranger comes only after this click.
    if (!address.isPresent) {

      // Ask for it.
      this.actions.loadPhoto(identifier);

      // It appears in its frame.
      return;
    }

    // Escape closes the box too.
    const photoBox = openBox([
      createElement("img", { className: "large-photo", identifier: "large-photo", attributes: { src: address.value, alt: facts.name } }),
      createButtonRow([createTextButton("save-photo-button", translate("Save"), () => this.actions.saveFile(identifier, facts)), createTextButton("message-box-button", translate("Close"), () => photoBox.close())]),
    ]);

    // Photos need more room than words.
    photoBox.classList.add("photo-box");
  }
}
