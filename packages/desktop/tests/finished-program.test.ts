/**
 * Tests that the finished program starts. Some code runs with Bun and its files, but not inside of one file.
 */

// The test runner, the files and the build.
import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { lookUp } from "@incordex/primitives";
import { spawn } from "bun";
import { compileDesk } from "../tools/compile-desk.ts";

/** The names of this computer in Rust, by the names in Bun. */
const RUST_NAMES: ReadonlyMap<string, string> = new Map([
  ["linux-x64", "x86_64-unknown-linux-gnu"],
  ["linux-arm64", "aarch64-unknown-linux-gnu"],
  ["darwin-x64", "x86_64-apple-darwin"],
  ["darwin-arm64", "aarch64-apple-darwin"],
  ["win32-x64", "x86_64-pc-windows-msvc"],
]);

/** Bun adds this by itself on Windows. */
const WINDOWS_ENDING = process.platform === "win32" ? ".exe" : "";

/** The program ended without a problem. */
const SUCCESS_EXIT_CODE = 0;

/** Compiling takes some seconds. */
const TEST_LIMIT_IN_MILLISECONDS = 60_000;

/** The desk needs a folder for its files. */
const WHOLE_FOLDER = { recursive: true, force: true };

/**
 * Starts the finished program without windows.
 *
 * @param programPath The program.
 * @param words The words behind it.
 * @param dataDirectory The folder for its files.
 * @returns Its exit code, and what it said about problems.
 */
async function runProgram(programPath: string, words: readonly string[], dataDirectory: string): Promise<readonly [number, string]> {

  // Without windows, the input is closed at once, and the desk ends.
  const child = spawn([programPath, ...words], { stdin: "ignore", stdout: "ignore", stderr: "pipe", env: { ...process.env, CHATTEN_DATA_DIRECTORY: dataDirectory } });

  // Read the problems until the end.
  const problems = await child.stderr.text();

  // The process has ended.
  return [await child.exited, problems];
}

// The desk and the node are in the same file, and both have to find all their parts.
test("the finished program starts as the desk and as the node", async () => {

  // Nothing of the project is near.
  const directory = mkdtempSync(join(tmpdir(), "chatten-finished-"));

  // The result has a name.
  const programPath = join(directory, "desk");

  // Every system with Bun has a name in Rust.
  const targetName = lookUp(RUST_NAMES, `${process.platform}-${process.arch}`);

  // Compile it for this computer.
  await compileDesk(targetName.isPresent ? targetName.value : "", programPath);

  // Start it for both jobs.
  const results = await Promise.all([runProgram(`${programPath}${WINDOWS_ENDING}`, [], directory), runProgram(`${programPath}${WINDOWS_ENDING}`, ["node", "help"], directory)]);

  // Nobody complains.
  expect(results).toEqual([[SUCCESS_EXIT_CODE, ""], [SUCCESS_EXIT_CODE, ""]]);

  // The program is large.
  rmSync(directory, WHOLE_FOLDER);
}, TEST_LIMIT_IN_MILLISECONDS);
