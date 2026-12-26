/**
 * Prepares photos and files for sending. Photos become smaller, and lose what the camera has written into them,
 * for example the place. A photo stays on Incordex forever, and nobody should give away an address by accident.
 */

// The rules for files, and the pens of the web view.
import { encodePicture, MAXIMUM_FILE_BYTE_LENGTH } from "@chatten/messages";
import { ABSENT, createPresent, type Optional } from "@incordex/primitives";
import { PRESENT_LOCALE } from "./language.ts";
import { listPens } from "./picture-file.ts";

/** The longest side of a photo after the change. */
const LONGEST_SIDE_LENGTH = 1_600;

/** Nobody sees the difference to a better one. */
const PHOTO_QUALITY = 0.82;

/** The kind of file for all photos. */
const PHOTO_KIND = "image/jpeg";

/** The kinds of files that are changed. Moving pictures and drawings would lose what makes them special. */
const CHANGED_KINDS: ReadonlySet<string> = new Set(["image/jpeg", "image/png", "image/webp", "image/bmp", "image/avif", "image/heic"]);

/** Finds the end of a name that tells the kind of file. */
const KIND_PATTERN = /\.[^.]*$/u;

/** The end of the name of every photo. */
const PHOTO_ENDING = ".jpg";

/** The start of the picture in both directions. */
const CORNER = 0;

/** A photo is never made larger. */
const FULL_SIZE = 1;

/** The color behind transparent pictures. */
const BACKGROUND_COLOR = "#ffffff";

/** A file without a picture. */
export const NO_ADDRESS = "";

/** A file that is ready to be sent. */
export interface PreparedFile {

  /** The name. */
  readonly fileName: string;

  /** The size in bytes. */
  readonly byteLength: number;

  /** The bytes in the base64 alphabet. */
  readonly content: string;

  /** The address under which the window can draw a photo, or an empty text. */
  readonly pictureAddress: string;
}

/**
 * Draws a photo in a size that is good for every screen.
 *
 * @param photo The photo.
 * @returns The canvas with the photo.
 */
function drawSmallPhoto(photo: ImageBitmap): HTMLCanvasElement {

  // Both sides change in the same way.
  const scale = Math.min(FULL_SIZE, LONGEST_SIDE_LENGTH / Math.max(photo.width, photo.height));

  // The canvas is never shown.
  const canvas = document.createElement("canvas");

  // Very flat photos keep at least one line.
  canvas.width = Math.max(FULL_SIZE, Math.round(photo.width * scale));

  // The same counts for the other side.
  canvas.height = Math.max(FULL_SIZE, Math.round(photo.height * scale));

  // Draw the photo.
  paintCanvas(canvas, photo);

  // Return the finished photo.
  return canvas;
}

/**
 * Paints a photo with the pen of a canvas.
 *
 * @param canvas The canvas.
 * @param photo The photo.
 * @returns Nothing.
 */
function paintCanvas(canvas: HTMLCanvasElement, photo: ImageBitmap): void {

  // There is at most one pen.
  listPens(canvas).forEach((pen) => paintPhoto(pen, photo));
}

/**
 * Fills a canvas with a photo.
 *
 * @param pen The pen of the canvas.
 * @param photo The photo.
 * @returns Nothing.
 */
function paintPhoto(pen: CanvasRenderingContext2D, photo: ImageBitmap): void {

  // Large photos must stay smooth.
  pen.imageSmoothingQuality = "high";

  // The file cannot be transparent.
  pen.fillStyle = BACKGROUND_COLOR;

  // Paint the background.
  pen.fillRect(CORNER, CORNER, pen.canvas.width, pen.canvas.height);

  // Draw the photo.
  pen.drawImage(photo, CORNER, CORNER, pen.canvas.width, pen.canvas.height);
}

/**
 * Writes a canvas as a file.
 *
 * @param canvas The canvas.
 * @returns A promise of the file. It is empty when the web view cannot write photos.
 */
function writePhoto(canvas: HTMLCanvasElement): Promise<Blob> {

  // The web view reports the result with a function.
  return new Promise((resolve) => canvas.toBlob((photoFile) => resolve(photoFile ?? new Blob()), PHOTO_KIND, PHOTO_QUALITY));
}

/**
 * Makes a photo smaller.
 *
 * @param file The file of the person.
 * @returns A promise of the photo, or of an absent value when the web view cannot read the file.
 */
async function shrinkPhoto(file: File): Promise<Optional<Blob>> {

  // The end of the name promises a photo, but the content can be anything.
  try {

    // Read the photo in the direction in which it was taken.
    const photo = await createImageBitmap(file);

    // Write it again.
    const smallPhoto = await writePhoto(drawSmallPhoto(photo));

    // An empty file means that it did not work.
    return smallPhoto.type === PHOTO_KIND ? createPresent(smallPhoto) : ABSENT;
  } catch {

    // It is sent as it is.
    return ABSENT;
  }
}

/**
 * Reads the bytes of a file.
 *
 * @param file The file.
 * @returns A promise of the bytes in the base64 alphabet.
 */
async function readContent(file: Blob): Promise<string> {

  // The desk gets everything as text.
  return encodePicture(new Uint8Array(await file.arrayBuffer()));
}

/**
 * Prepares a file for sending.
 *
 * @param file The file of the person.
 * @returns A promise of the file, or of an absent value when it is empty or too large.
 */
export async function prepareFile(file: File): Promise<Optional<PreparedFile>> {

  // Other files are not changed.
  const photo = CHANGED_KINDS.has(file.type) ? await shrinkPhoto(file) : ABSENT;

  // The photo takes the place of the file.
  const [content, fileName] = photo.isPresent ? [photo.value, file.name.replace(KIND_PATTERN, NO_ADDRESS) + PHOTO_ENDING] : [file, file.name];

  // Look at the size after the photo became smaller.
  if (content.size > MAXIMUM_FILE_BYTE_LENGTH || content.size === CORNER) {

    // The window explains it.
    return ABSENT;
  }

  // Return the finished file.
  return createPresent({ fileName, byteLength: content.size, content: await readContent(content), pictureAddress: photo.isPresent ? URL.createObjectURL(photo.value) : NO_ADDRESS });
}

/** The bytes in a kilobyte, as people count them. */
const KILOBYTE = 1_000;

/** The bytes in a megabyte. */
const MEGABYTE = 1_000_000;

/** One digit behind the point is enough. */
const SIZE_FORMAT = new Intl.NumberFormat(PRESENT_LOCALE, { maximumFractionDigits: 1 });

/**
 * Writes the size of a file for people.
 *
 * @param byteLength The number of bytes.
 * @returns The size.
 */
export function describeSize(byteLength: number): string {

  // Nobody counts single bytes.
  return byteLength < MEGABYTE ? `${SIZE_FORMAT.format(Math.ceil(byteLength / KILOBYTE))} KB` : `${SIZE_FORMAT.format(byteLength / MEGABYTE)} MB`;
}
