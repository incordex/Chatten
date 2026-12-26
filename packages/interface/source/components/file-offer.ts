/**
 * The bar above the words that shows a photo or a file before it is sent, with its price.
 */

// The events, the preparation of files, and the small helpers.
import type { FilePricedEvent } from "@chatten/desk-protocol";
import { ABSENT, createPresent, type Optional } from "@incordex/primitives";
import { createButton, createDrawing, createElement } from "../foundation/elements.ts";
import { describeSize, NO_ADDRESS, prepareFile, type PreparedFile } from "../foundation/file-reader.ts";
import { translate } from "../foundation/language.ts";
import { showToast } from "./boxes.ts";
import { FILE_DRAWING } from "./drawings.ts";

/** What the bar can ask for. */
export interface FileOfferActions {

  /** Asks what a file costs. */
  readonly askPrice: (byteLength: number) => void;

  /** Opens the window about postage. */
  readonly showPostage: () => void;

  /** The bar has appeared or has left. */
  readonly handleChange: () => void;
}

/** The number of elements in an empty list. */
const NOTHING = 0;

/** Nothing is written. */
const NO_TEXT = "";

/** Shows a file before it is sent. */
export class FileOffer {

  /** The bar. */
  readonly element = createElement("div", { className: "file-offer", identifier: "file-offer", attributes: { role: "status" } });

  /** The words about the price. */
  private readonly priceLine = createElement("span", { className: "offer-price", identifier: "offer-price" });

  /** What the bar can ask for. */
  private readonly actions: FileOfferActions;

  /** The file. */
  private file: Optional<PreparedFile> = ABSENT;

  /** Whether the file can be sent. */
  private isReady = false;

  /**
   * Creates an empty bar.
   *
   * @param actions What the bar can ask for.
   */
  constructor(actions: FileOfferActions) {

    // Keep the actions.
    this.actions = actions;

    // Most messages have no file.
    this.element.hidden = true;
  }

  /**
   * Shows the first of several files.
   *
   * @param files The files that were chosen, dropped or pasted.
   * @returns Nothing.
   */
  offer(files: Iterable<File>): void {

    // Every message has room for one file.
    const [firstFile, ...otherFiles] = files;

    // Somebody may have dropped a text.
    if (firstFile instanceof File) {

      // Reading takes a moment.
      this.prepare(firstFile).catch((failure: unknown) => showToast(String(failure)));
    }

    // Do not lose anything in silence.
    if (otherFiles.length > NOTHING) {

      // Explain it.
      showToast(translate("One file at a time, please."));
    }
  }

  /**
   * Prepares a file and shows it.
   *
   * @param file The file.
   * @returns A promise that resolves when the bar shows the file.
   */
  private async prepare(file: File): Promise<void> {

    // Photos become smaller.
    const preparedFile = await prepareFile(file);

    // Some files are too large.
    if (!preparedFile.isPresent) {

      // Say why.
      showToast(translate("A file can have up to 4 MB, and it must not be empty."));

      // Show nothing.
      return;
    }

    // Free the file before.
    this.clear();

    // Remember the file.
    this.file = preparedFile;

    // The price is on its way.
    this.priceLine.replaceChildren(translate("Asking for the price..."));

    // Show the file.
    this.element.replaceChildren(...this.createParts(preparedFile.value));

    // Show the bar.
    this.element.hidden = false;

    // Everything stays forever, and that has a price.
    this.actions.askPrice(preparedFile.value.byteLength);

    // The words come next.
    this.actions.handleChange();
  }

  /**
   * Draws the parts of the bar.
   *
   * @param file The file.
   * @returns The elements.
   */
  private createParts(file: PreparedFile): readonly Node[] {

    // Photos show themselves, and other files show a sheet.
    const picture = file.pictureAddress === NO_ADDRESS ? createDrawing(FILE_DRAWING, "offer-picture") : createElement("img", { className: "offer-picture", attributes: { src: file.pictureAddress, alt: NO_TEXT } });

    // The name and the price stand beside it.
    return [
      picture,
      createElement("span", { className: "offer-words" }, [createElement("span", { className: "offer-name", text: file.fileName, hint: file.fileName }), this.priceLine]),
      createButton({ className: "format-button", identifier: "cancel-offer", text: "✕", hint: translate("Do not send this file") }, () => {

        // Forget the file.
        this.clear();

        // The words stay.
        this.actions.handleChange();
      }),
    ];
  }

  /**
   * Shows the price.
   *
   * @param event The answer of the desk.
   * @returns Nothing.
   */
  showPrice(event: FilePricedEvent): void {

    // The answer can belong to a file of another window.
    if (!this.file.isPresent || this.file.value.byteLength !== event.byteLength) {

      // Wait for the right one.
      return;
    }

    // Only a known price can be paid.
    this.isReady = event.isAffordable;

    // Read the size.
    const size = describeSize(event.byteLength);

    // Nobody knows a price without a cabinet or a node.
    const text = event.priceText === NO_TEXT ? translate("{size}. Photos and files need a place on Incordex. Yours is not ready yet.", { size }) : translate("{size}, kept forever for {price} coins", { size, price: event.priceText });

    // Offer help when there are not enough coins.
    this.priceLine.replaceChildren(text, ...(event.isAffordable ? [] : [" ", createButton({ className: "link-button", text: translate("Get Postage") }, this.actions.showPostage)]));
  }

  /**
   * Tells whether a file waits here.
   *
   * @returns True when the bar shows one.
   */
  hasFile(): boolean {

    // The file can still be too expensive.
    return this.file.isPresent;
  }

  /**
   * Takes the file for sending.
   *
   * @returns The file, or an absent value when it cannot be sent.
   */
  take(): Optional<PreparedFile> {

    // Nothing leaves without a price.
    if (!this.file.isPresent || !this.isReady) {

      // The bar explains why.
      return ABSENT;
    }

    // Read the file before it is forgotten.
    const file = this.file.value;

    // The bar has done its work.
    this.clear();

    // Hand it over.
    return createPresent(file);
  }

  /**
   * Forgets the file.
   *
   * @returns Nothing.
   */
  clear(): void {

    // The web view keeps a photo until it is told to forget it.
    if (this.file.isPresent && this.file.value.pictureAddress !== NO_ADDRESS) {

      // Forget it.
      URL.revokeObjectURL(this.file.value.pictureAddress);
    }

    // There is no file.
    this.file = ABSENT;

    // There is nothing to send.
    this.isReady = false;

    // Hide the bar.
    this.element.hidden = true;
  }
}

/** The name under which the web view announces files. */
const FILES_TYPE = "Files";

/** The name under which the web view announces addresses. */
const ADDRESS_TYPE = "text/uri-list";

/** The web view does not tell the address. */
const HIDDEN_ADDRESS = "";

/** The web view hands over no file. */
const NO_FILES = 0;

/**
 * Lists what the web view hands over.
 *
 * @param nativeEvent Something was pasted, or moves above the window.
 * @returns A list with one element, or an empty list.
 */
function listTransfers(nativeEvent: ClipboardEvent | DragEvent): readonly DataTransfer[] {

  // The native value can be missing.
  return [nativeEvent instanceof ClipboardEvent ? nativeEvent.clipboardData : nativeEvent.dataTransfer].filter((transfer) => transfer instanceof DataTransfer);
}

/**
 * Tells whether files move above the window. Their content is a secret until they are dropped.
 *
 * @param dragEvent The movement.
 * @returns True for files.
 */
export function carriesFiles(dragEvent: DragEvent): boolean {

  // Texts and buddies have other names.
  return listTransfers(dragEvent).some((transfer) => transfer.types.includes(FILES_TYPE));
}

/**
 * Tells whether an address moves above the window. Some systems announce files in this way.
 *
 * @param dragEvent The movement.
 * @returns True for addresses.
 */
function carriesAddresses(dragEvent: DragEvent): boolean {

  // A link from a chat has this type too.
  return listTransfers(dragEvent).some((transfer) => transfer.types.includes(ADDRESS_TYPE));
}

/**
 * Tells whether somebody has dropped a file that the web view does not hand over. The one on Linux announces an address
 * then, and keeps it secret.
 *
 * @param dragEvent The drop.
 * @returns True for a file that stays hidden.
 */
export function hidesFiles(dragEvent: DragEvent): boolean {

  // An ordinary link can be read.
  return listTransfers(dragEvent).some((transfer) => transfer.files.length === NO_FILES && transfer.types.includes(ADDRESS_TYPE) && transfer.getData(ADDRESS_TYPE) === HIDDEN_ADDRESS);
}

/**
 * Keeps the web view from opening something that was dropped, because the window would be gone.
 *
 * @returns Nothing.
 */
export function prepareDrops(): void {

  /**
   * Stops the web view for files and addresses. Marked text can still move into a text field.
   *
   * @param dragEvent The movement or the drop.
   * @returns Nothing.
   */
  function stopOpening(dragEvent: DragEvent): void {

    // Both can turn into a page.
    if (carriesFiles(dragEvent) || carriesAddresses(dragEvent)) {

      // The windows decide what happens.
      dragEvent.preventDefault();
    }
  }

  // Without the first one, there is no second one.
  document.addEventListener("dragover", stopOpening);

  // This is where a page would open.
  document.addEventListener("drop", stopOpening);
}

/**
 * Selects the files of something that was dropped or pasted.
 *
 * @param nativeEvent What has happened.
 * @returns The files. A text has none.
 */
export function listTransferredFiles(nativeEvent: ClipboardEvent | DragEvent): readonly File[] {

  // Turn the native list into an ordinary one.
  return listTransfers(nativeEvent).flatMap((transfer) => Array.from(transfer.files));
}

/**
 * Lists the files of a field.
 *
 * @param fileField The field.
 * @returns The files that were chosen.
 */
export function listChosenFiles(fileField: HTMLInputElement): readonly File[] {

  // A field of another kind would have no list.
  return [fileField.files].flatMap((files) => (files instanceof FileList ? Array.from(files) : []));
}
