/**
 * Turns any photo into a small square picture for buddies.
 */

// The rules for pictures.
import { decodePicture, isBuddyPicture, PICTURE_SIDE_LENGTH, readPictureAddress } from "@chatten/messages";
import { ABSENT, createNumberRange, findFirst, type Optional } from "@incordex/primitives";

/** The kind of file that every web view can write. */
const PICTURE_KIND = "image/jpeg";

/** The best quality. Nobody would see a better one in such a small picture. */
const BEST_QUALITY = 0.92;

/** How much worse each attempt is than the one before. */
const QUALITY_STEP = 0.09;

/** The number of attempts. Most photos fit with one of the first. */
const QUALITY_COUNT = 10;

/** The start of the picture in both directions. */
const CORNER = 0;

/** Half of the space that is left over goes to each side. */
const NUMBER_OF_SIDES = 2;

/** The color behind transparent photos. */
const BACKGROUND_COLOR = "#ffffff";

/**
 * Draws the middle of a photo.
 *
 * @param pen The pen of the canvas.
 * @param photo The photo.
 * @returns Nothing.
 */
function drawMiddle(pen: CanvasRenderingContext2D, photo: ImageBitmap): void {

  // The shorter side fills the square.
  const cutLength = Math.min(photo.width, photo.height);

  // Large photos must stay smooth.
  pen.imageSmoothingQuality = "high";

  // The file cannot be transparent.
  pen.fillStyle = BACKGROUND_COLOR;

  // Paint the background.
  pen.fillRect(CORNER, CORNER, PICTURE_SIDE_LENGTH, PICTURE_SIDE_LENGTH);

  // Draw the middle of the photo.
  pen.drawImage(
    photo,
    (photo.width - cutLength) / NUMBER_OF_SIDES,
    (photo.height - cutLength) / NUMBER_OF_SIDES,
    cutLength,
    cutLength,
    CORNER,
    CORNER,
    PICTURE_SIDE_LENGTH,
    PICTURE_SIDE_LENGTH,
  );
}

/**
 * Lists the pens of a canvas.
 *
 * @param canvas The canvas.
 * @returns A list with one pen. It is empty when the web view cannot draw.
 */
export function listPens(canvas: HTMLCanvasElement): readonly CanvasRenderingContext2D[] {

  // Every web view has a pen for a new canvas.
  return [canvas.getContext("2d")].filter((pen) => pen instanceof CanvasRenderingContext2D);
}

/**
 * Draws a photo on a canvas.
 *
 * @param canvas The canvas.
 * @param photo The photo.
 * @returns Nothing.
 */
function drawPhoto(canvas: HTMLCanvasElement, photo: ImageBitmap): void {

  // There is at most one pen.
  listPens(canvas).forEach((pen) => drawMiddle(pen, photo));
}

/**
 * Creates a small square with the middle of a photo.
 *
 * @param photo The photo.
 * @returns The canvas with the square.
 */
function createSquare(photo: ImageBitmap): HTMLCanvasElement {

  // The canvas is never shown.
  const canvas = document.createElement("canvas");

  // Set the width.
  canvas.width = PICTURE_SIDE_LENGTH;

  // Set the height.
  canvas.height = PICTURE_SIDE_LENGTH;

  // Draw the photo.
  drawPhoto(canvas, photo);

  // Return the finished square.
  return canvas;
}

/**
 * Writes a square in all qualities.
 *
 * @param canvas The square.
 * @returns The pictures in the base64 alphabet, the best one first.
 */
function encodeSquare(canvas: HTMLCanvasElement): readonly string[] {

  // The square is so small that this takes only a moment.
  return createNumberRange(QUALITY_COUNT).map((position) => readPictureAddress(canvas.toDataURL(PICTURE_KIND, BEST_QUALITY - position * QUALITY_STEP)));
}

/**
 * Creates a picture from a file.
 *
 * @param file The file that the person has chosen.
 * @returns A promise of the picture in the base64 alphabet, or of an absent value when the file is no photo.
 */
export async function createPicture(file: File): Promise<Optional<string>> {

  // The file can be anything.
  try {

    // Let the web view read the photo.
    const photo = await createImageBitmap(file);

    // Take the best quality that fits.
    return findFirst(encodeSquare(createSquare(photo)), (picture) => isBuddyPicture(decodePicture(picture)));
  } catch {

    // The window explains the problem.
    return ABSENT;
  }
}
