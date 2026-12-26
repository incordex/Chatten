/**
 * Draws the number of new messages onto the icon of the program.
 */

// The pen can be missing.
import { takeFirst } from "./element-lists.ts";

/** Larger numbers are not readable in the tray. */
const LARGEST_COUNT = 9;

/** The size of the circle, as a part of the icon. */
const CIRCLE_PART = 0.6;

/** The size of the letters, as a part of the circle. */
const LETTER_PART = 0.78;

/** A circle has two halves. */
const HALVES = 2;

/** The start of a full turn. */
const TURN_START = 0;

/** A full turn. */
const FULL_TURN = Math.PI * HALVES;

/** The left and the upper edge. */
const EDGE = 0;

/** The color of the circle. */
const CIRCLE_COLOR = "#e0342f";

/** The color of the number. */
const NUMBER_COLOR = "#ffffff";

/**
 * Lists the pens for a canvas.
 *
 * @param canvas The canvas.
 * @returns A list with the pen. It is empty in very old web views.
 */
function listPens(canvas: OffscreenCanvas): readonly OffscreenCanvasRenderingContext2D[] {

  // The native function can come back with nothing.
  return [canvas.getContext("2d")].filter((pen) => pen instanceof OffscreenCanvasRenderingContext2D);
}

/**
 * Draws a number onto an icon.
 *
 * @param pixels The colors of the icon.
 * @param width The width of the icon.
 * @param height The height of the icon.
 * @param unreadCount The number.
 * @returns The colors of the new icon.
 */
export function drawBadge(pixels: Uint8Array, width: number, height: number, unreadCount: number): Uint8Array {

  // Nobody sees this canvas.
  const pen = takeFirst(listPens(new OffscreenCanvas(width, height)));

  // Very old web views cannot draw.
  if (!pen.isPresent) {

    // Keep the icon.
    return pixels;
  }

  // Take the pen out of the optional.
  const context = pen.value;

  // Start with the kitten.
  context.putImageData(new ImageData(new Uint8ClampedArray(pixels), width, height), EDGE, EDGE);

  // Compute the size of the circle.
  const radius = (width * CIRCLE_PART) / HALVES;

  // The circle sits in the lower right corner.
  context.beginPath();

  // Draw the whole circle.
  context.arc(width - radius, height - radius, radius, TURN_START, FULL_TURN);

  // Choose the color.
  context.fillStyle = CIRCLE_COLOR;

  // Fill it.
  context.fill();

  // The number has another color.
  context.fillStyle = NUMBER_COLOR;

  // The number is as large as possible.
  context.font = `bold ${radius * HALVES * LETTER_PART}px sans-serif`;

  // The number is in the middle.
  context.textAlign = "center";

  // The same from top to bottom.
  context.textBaseline = "middle";

  // Write the number.
  context.fillText(unreadCount > LARGEST_COUNT ? `${LARGEST_COUNT}+` : String(unreadCount), width - radius, height - radius, radius * HALVES);

  // The native part wants plain bytes.
  return new Uint8Array(context.getImageData(EDGE, EDGE, width, height).data);
}
