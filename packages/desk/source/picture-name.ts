/**
 * Names pictures. Two computers can compare names instead of whole pictures.
 */

// The native hash function and the pictures.
import { createHash } from "node:crypto";
import { createPictureAddress, NO_PICTURE } from "@chatten/messages";
import type { PictureView } from "@chatten/desk-protocol";
import type { AccountState } from "@chatten/account-store";

/** The hash function. */
const HASH_FUNCTION = "sha256";

/** Stands for somebody without a picture. */
export const NO_PICTURE_NAME = "";

/** The start of a text. */
const FIRST_POSITION = 0;

/** So many characters of the hash are enough to tell pictures apart. */
const NAME_LENGTH = 32;

/**
 * Names a picture.
 *
 * @param picture The picture in the base64 alphabet, or an empty text.
 * @returns The name. Equal pictures have equal names, and no picture has an empty name.
 */
export function computePictureName(picture: string): string {

  // Nothing needs no name.
  return picture === NO_PICTURE ? NO_PICTURE_NAME : createHash(HASH_FUNCTION).update(picture).digest("hex").slice(FIRST_POSITION, NAME_LENGTH);
}

/**
 * Lists all pictures.
 *
 * @param state The state of the account.
 * @returns The own picture followed by the pictures of all contacts. Some of them are empty.
 */
function listPictures(state: AccountState): readonly string[] {

  // The own picture is drawn too.
  return [state.picture, ...state.contacts.map((contact) => contact.picture)];
}

/**
 * Describes all pictures for the windows.
 *
 * @param state The state of the account.
 * @returns The own picture and the pictures of all contacts, without the people who have none.
 */
export function createPictureViews(state: AccountState): readonly PictureView[] {

  // Leave out what does not exist.
  return listPictures(state).flatMap((picture) =>
    picture === NO_PICTURE ? [] : [{ pictureName: computePictureName(picture), pictureAddress: createPictureAddress(picture) }],
  );
}
