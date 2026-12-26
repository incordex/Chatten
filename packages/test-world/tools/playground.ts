/**
 * A playground for trying Chatten alone: an IRC server, an Incordex node, and the windows of two people in the browser.
 *
 * Everything starts empty, and nothing remains after the end.
 */

// The native tools, the small world and the settings.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { STANDARD_NODE_SETTINGS, writeNodeSettings, writeSettings } from "@chatten/account-store";
import { ERGO_PATH, type IncordexWorld, LOCAL_HOST, startIncordexWorld, startIrcWorld } from "@chatten/test-world";
import { decodeAddress } from "@incordex/wallet";

/** The program that shows the windows in the browser. */
const PREVIEW_PATH = fileURLToPath(new URL("../../desk-application/source/preview.ts", import.meta.url));

/** The port of the first person. */
const FIRST_PREVIEW_PORT = 4041;

/** The port of the second person. */
const SECOND_PREVIEW_PORT = 4042;

/** The exit code of a program that ended as planned. */
const SUCCESS_EXIT_CODE = 0;

/** The exit code of a program that could not start. */
const FAILURE_EXIT_CODE = 1;

/** Deletes a folder with everything in it. */
const WITH_CONTENT = { recursive: true, force: true };

/** What people read first. */
const WELCOME_TEXT = `
Two people can chat now:

  http://${LOCAL_HOST}:${FIRST_PREVIEW_PORT}
  http://${LOCAL_HOST}:${SECOND_PREVIEW_PORT}

1. Click "Get a Screen Name" in both pages, and use any names and passwords.
2. Messages arrive at once, but saving them costs postage. Click the bar at the bottom of
   the buddy list, copy the address, and paste it here. The node then mines for you.

Ctrl+C ends everything.
`;

/**
 * Tells whether a text is an address of Incordex.
 *
 * @param text The text.
 * @returns True when the node can mine for it.
 */
function isAddress(text: string): boolean {

  // The decoder checks everything.
  try {

    // The result does not matter.
    decodeAddress(text);

    // The text is fine.
    return true;
  } catch {

    // People can paste anything.
    return false;
  }
}

/**
 * Starts the windows of one person.
 *
 * @param directory The folder of the playground.
 * @param previewPort The port of the person.
 * @param ircPort The port of the IRC server.
 * @param world The node.
 * @returns Nothing.
 */
function startPreview(directory: string, previewPort: number, ircPort: number, world: IncordexWorld): void {

  // Each person has a computer of their own.
  const dataDirectory = join(directory, String(previewPort));

  // Point Chatten to the servers of the playground.
  writeSettings(dataDirectory, { ircHost: LOCAL_HOST, ircPort, nodeHost: LOCAL_HOST, nodePort: world.port });

  // The own node is off, but one click is enough.
  writeNodeSettings(dataDirectory, { ...STANDARD_NODE_SETTINGS, lightHost: LOCAL_HOST, lightPort: world.lightPort });

  // The program ends together with this one.
  Bun.spawn(["bun", PREVIEW_PATH], {
    env: { ...process.env, CHATTEN_PREVIEW_PORT: String(previewPort), CHATTEN_DATA_DIRECTORY: dataDirectory },
    stdout: "ignore",
    stderr: "inherit",
  });
}

// The playground needs a real IRC server.
if (ERGO_PATH === "") {

  // Explain how to get one.
  console.error("Download the Ergo IRC server from https://github.com/ergochat/ergo/releases, and set ERGO_PATH to its program.");

  // There is nothing to play with.
  process.exit(FAILURE_EXIT_CODE);
}

/** The folder of the playground. */
const playgroundDirectory = mkdtempSync(join(tmpdir(), "chatten-playground-"));

/** Both servers. */
const [ircWorld, incordexWorld] = await Promise.all([startIrcWorld(), startIncordexWorld()]);

// Start the first person.
startPreview(playgroundDirectory, FIRST_PREVIEW_PORT, ircWorld.port, incordexWorld);

// Start the second person.
startPreview(playgroundDirectory, SECOND_PREVIEW_PORT, ircWorld.port, incordexWorld);

// Explain what to do.
console.log(WELCOME_TEXT);

// Read what is pasted.
createInterface({ input: process.stdin }).on("line", (lineText) => {

  // Spaces come along when people copy.
  const address = lineText.trim();

  // Mistakes must not stop the node.
  if (isAddress(address)) {

    // The next rewards go there.
    incordexWorld.mineFor(address);

    // Confirm it.
    console.log("The node mines for this address now. The first coins arrive within a few seconds.");
  } else {

    // Ask again.
    console.log("This is not an Incordex address.");
  }
});

// Clean up at the end.
process.on("SIGINT", () => {

  // Stop the IRC server.
  ircWorld.close();

  // Stop the node.
  incordexWorld.close();

  // Leave nothing behind.
  rmSync(playgroundDirectory, WITH_CONTENT);

  // The windows end too.
  process.exit(SUCCESS_EXIT_CODE);
});
