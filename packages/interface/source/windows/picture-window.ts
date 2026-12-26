/**
 * The window in which people choose their picture.
 */

// The controls and the state.
import { translate } from "../foundation/language.ts";
import { NO_PICTURE } from "@chatten/messages";
import type { SelfView } from "@chatten/desk-protocol";
import { showMessageBox } from "../components/boxes.ts";
import { createButtonRow, createParagraph, createTextButton } from "../components/controls.ts";
import { createPortrait } from "../components/portrait.ts";
import { createWindowFrame } from "../components/window-frame.ts";
import { createElement } from "../foundation/elements.ts";
import { createPicture } from "../foundation/picture-file.ts";
import type { OpenWindow, WindowContext } from "../foundation/window-context.ts";

/** Explains what happens with the picture. */
const PICTURE_TEXT = "Your buddies see this picture beside your name. Chatten cuts out the middle and makes it small.";

/** Explains the costs. */
const COST_TEXT = "It is saved on Incordex once, sealed, so that your recovery words bring it back. That costs a few stamps, and there is no way to delete it from there.";

/** Explains a file that is no photo. */
const WRONG_FILE_TEXT = "Chatten cannot read this file. Please choose a photo, for example a JPEG or a PNG file.";

/**
 * Uses the files that the person has chosen.
 *
 * @param context The window.
 * @param files The files. There is at most one.
 * @returns Nothing.
 */
function useFiles(context: WindowContext, files: readonly File[]): void {

  // Reading takes a moment.
  files.forEach((file) => {

    // Make the photo small.
    createPicture(file)
      .then((picture) => {

        // The file can be anything.
        if (picture.isPresent) {

          // The desk tells all buddies.
          context.sendCommand({ kind: "set-picture", picture: picture.value });
        } else {

          // Explain the problem.
          showMessageBox(translate(WRONG_FILE_TEXT));
        }
      })
      .catch((failure: unknown) => showMessageBox(String(failure)));
  });
}

/**
 * Opens the window for the picture.
 *
 * @param context The window.
 * @returns The open window.
 */
export function openPictureWindow(context: WindowContext): OpenWindow {

  // Draw the frame.
  const frame = createWindowFrame(context, true);

  // Name the window.
  frame.changeTitle(translate("Buddy Picture"));

  // The native field opens the dialog of the system.
  const fileField = createElement("input", { className: "hidden-field", identifier: "picture-file", attributes: { name: "picture-file", type: "file", accept: "image/*", "aria-label": translate("Photo"), tabindex: "-1" } });

  // Use the photo at once.
  fileField.addEventListener("change", () => {

    // Read the files.
    useFiles(context, Array.from(fileField.files ?? []));

    // The same file can be chosen again.
    fileField.value = "";
  });

  // The place of the portrait.
  const portraitPlace = createElement("div", { className: "portrait-place", identifier: "portrait-place" });

  // Only somebody with a picture can remove it.
  const removeButton = createTextButton("remove-picture-button", translate("Remove"), () => context.sendCommand({ kind: "set-picture", picture: NO_PICTURE }));

  // Put everything into the window.
  frame.replaceContent([
    createElement("div", { className: "picture-choice", identifier: "picture-choice" }, [
      portraitPlace,
      createElement("div", { className: "picture-words" }, [createParagraph(translate(PICTURE_TEXT)), createElement("p", { className: "small-text", text: translate(COST_TEXT) })]),
    ]),
    fileField,
    createButtonRow([createTextButton("choose-picture-button", translate("Choose Photo..."), () => fileField.click()), removeButton, createTextButton("close-picture-button", translate("Close"), context.closeWindow)]),
  ]);

  /**
   * Shows the current picture.
   *
   * @param self The person.
   * @returns Nothing.
   */
  function showPicture(self: SelfView): void {

    // Draw it as buddies see it.
    portraitPlace.replaceChildren(createPortrait(self.screenName, self.pictureName, "large-portrait"));

    // There may be nothing to remove.
    removeButton.hidden = self.pictureName === "";
  }

  // Follow the state.
  return {
    handleEvent: (event) => {

      // Other events do not matter.
      if (event.kind === "snapshot") {

        // Show the picture.
        showPicture(event.snapshot.self);
      }
    },
  };
}
