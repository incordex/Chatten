/**
 * Prepares the native program: bundles the windows, and compiles the desk into one file that needs no installed Bun.
 */

// The native tools for paths and processes.
import { fileURLToPath } from "node:url";
import { $, build } from "bun";
import { compileDesk } from "./compile-desk.ts";

/** The variable in which Tauri tells for which system it builds. */
const TARGET_VARIABLE = "TAURI_ENV_TARGET_TRIPLE";

/** The page of all windows. */
const INTERFACE_PAGE = fileURLToPath(new URL("../../interface/source/index.html", import.meta.url));

/** Where Tauri looks for the page. */
const INTERFACE_DIRECTORY = fileURLToPath(new URL("../../../distribution/interface", import.meta.url));

/** Where Tauri looks for the desk. The name of the system follows. */
const DESK_FILE_PREFIX = fileURLToPath(new URL("../source-tauri/binaries/chatten-desk-", import.meta.url));

/**
 * Finds out for which system the program is built.
 *
 * @returns The name of the system in Rust.
 */
async function readTargetName(): Promise<string> {

  // Tauri knows best. Without Tauri, the program is built for this computer.
  return process.env[TARGET_VARIABLE] ?? (await $`rustc --print host-tuple`.text()).trim();
}

/**
 * Bundles the windows.
 *
 * @returns A promise that resolves when the files are written.
 */
async function bundleInterface(): Promise<void> {

  // The page names its scripts and its style sheet.
  await build({ entrypoints: [INTERFACE_PAGE], outdir: INTERFACE_DIRECTORY, minify: true });
}

// Tauri or this computer names the system.
const targetName = await readTargetName();

// Both parts are independent of each other.
await Promise.all([bundleInterface(), compileDesk(targetName, `${DESK_FILE_PREFIX}${targetName}`)]);
