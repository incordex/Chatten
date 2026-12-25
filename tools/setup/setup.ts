/**
 * Fetches the source of Incordex, on which Chatten builds, and installs everything.
 *
 * Incordex is private, so its source is never part of this repository. Git must be allowed to read it.
 */

// The native tools for files and processes.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { $ } from "bun";

/** Where Incordex comes from. */
const INCORDEX_ADDRESS = "https://github.com/incordex/incordex.git";

/** The state of Incordex with which Chatten was tested. */
const INCORDEX_COMMIT = "abb91edbe5d36423ebd3b47672f2c3787322a7082baa7a3cb5eedd5baea64daf";

/** The folder of this repository. */
const ROOT_DIRECTORY = fileURLToPath(new URL("../..", import.meta.url));

/** Where the source goes. Git ignores this folder. */
const INCORDEX_DIRECTORY = fileURLToPath(new URL("../../vendor/incordex", import.meta.url));

// Download Incordex only once.
if (!existsSync(INCORDEX_DIRECTORY)) {

  // Git asks for the sign-on when it is needed.
  await $`git clone ${INCORDEX_ADDRESS} ${INCORDEX_DIRECTORY}`;
}

// Learn about new commits.
await $`git -C ${INCORDEX_DIRECTORY} fetch origin`;

// Everybody works with the same state.
await $`git -C ${INCORDEX_DIRECTORY} checkout --quiet --detach ${INCORDEX_COMMIT}`;

// Install Chatten together with Incordex.
await $`bun install`.cwd(ROOT_DIRECTORY);
