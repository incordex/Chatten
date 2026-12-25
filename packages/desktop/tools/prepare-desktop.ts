/**
 * Prepares the native program: bundles the windows, and compiles the desk into one file that needs no installed Bun.
 */

// The native tools for paths and processes.
import { fileURLToPath } from "node:url";
import { lookUp } from "@incordex/primitives";
import { $, build } from "bun";

/** The variable in which Tauri tells for which system it builds. */
const TARGET_VARIABLE = "TAURI_ENV_TARGET_TRIPLE";

/** The page of all windows. */
const INTERFACE_PAGE = fileURLToPath(new URL("../../interface/source/index.html", import.meta.url));

/** Where Tauri looks for the page. */
const INTERFACE_DIRECTORY = fileURLToPath(new URL("../../../distribution/interface", import.meta.url));

/** The program behind the windows. */
const DESK_SOURCE = fileURLToPath(new URL("../../desk-application/source/main.ts", import.meta.url));

/** Where Tauri looks for the desk. The name of the system follows. */
const DESK_FILE_PREFIX = fileURLToPath(new URL("../source-tauri/binaries/chatten-desk-", import.meta.url));

/** The systems that Chatten can be built for, by their names in Rust. */
const BUN_TARGETS: ReadonlyMap<string, Bun.Build.CompileTarget> = new Map<string, Bun.Build.CompileTarget>([
  ["x86_64-unknown-linux-gnu", "bun-linux-x64"],
  ["aarch64-unknown-linux-gnu", "bun-linux-arm64"],
  ["x86_64-apple-darwin", "bun-darwin-x64"],
  ["aarch64-apple-darwin", "bun-darwin-arm64"],
  ["x86_64-pc-windows-msvc", "bun-windows-x64"],
  ["x86_64-pc-windows-gnu", "bun-windows-x64"],
]);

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

/**
 * Compiles the desk.
 *
 * @param targetName The name of the system in Rust.
 * @returns A promise that resolves when the file is written.
 */
async function compileDesk(targetName: string): Promise<void> {

  // Look up the name of the system in Bun.
  const bunTarget = lookUp(BUN_TARGETS, targetName);

  // Some systems have no Bun.
  if (!bunTarget.isPresent) {

    // Explain what is wrong.
    throw new Error(`Chatten cannot be built for ${targetName}.`);
  }

  // Bun adds the file ending of Windows itself.
  await build({ entrypoints: [DESK_SOURCE], minify: true, compile: { target: bunTarget.value, outfile: `${DESK_FILE_PREFIX}${targetName}` } });
}

// Both parts are independent of each other.
await Promise.all([bundleInterface(), compileDesk(await readTargetName())]);
