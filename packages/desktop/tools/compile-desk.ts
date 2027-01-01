/**
 * Compiles the desk into one file that needs no installed Bun.
 */

// The native tools for paths, and the compiler.
import { fileURLToPath } from "node:url";
import { lookUp } from "@incordex/primitives";
import { type BunPlugin, build } from "bun";

/** The program behind the windows. */
const DESK_SOURCE = fileURLToPath(new URL("../../desk-application/source/main.ts", import.meta.url));

/** Stands in for the compiler of contracts. */
const ABSENT_COMPILER = fileURLToPath(new URL("absent-compiler.ts", import.meta.url));

/** The package that cannot be part of a finished program. */
const COMPILER_PATTERN = /^@incordex\/temperature-compiler$/u;

/** The systems that Chatten can be built for, by their names in Rust. */
const BUN_TARGETS: ReadonlyMap<string, Bun.Build.CompileTarget> = new Map<string, Bun.Build.CompileTarget>([
  ["x86_64-unknown-linux-gnu", "bun-linux-x64"],
  ["aarch64-unknown-linux-gnu", "bun-linux-arm64"],
  ["x86_64-apple-darwin", "bun-darwin-x64"],
  ["aarch64-apple-darwin", "bun-darwin-arm64"],
  ["x86_64-pc-windows-msvc", "bun-windows-x64"],
  ["x86_64-pc-windows-gnu", "bun-windows-x64"],
]);

/** Leaves the compiler of contracts out. This also saves nine megabytes of source text. */
const WITHOUT_COMPILER: BunPlugin = {
  name: "without-compiler",
  setup: (builder) => {

    // A name that the stand-in does not have stops the build, so nothing is missing silently.
    builder.onResolve({ filter: COMPILER_PATTERN }, () => ({ path: ABSENT_COMPILER }));
  },
};

/**
 * Compiles the desk.
 *
 * @param targetName The name of the system in Rust.
 * @param outputPath The path of the result. Bun adds the file ending of Windows itself.
 * @returns A promise that resolves when the file is written.
 */
export async function compileDesk(targetName: string, outputPath: string): Promise<void> {

  // Look up the name of the system in Bun.
  const bunTarget = lookUp(BUN_TARGETS, targetName);

  // Some systems have no Bun.
  if (!bunTarget.isPresent) {

    // Explain what is wrong.
    throw new Error(`Chatten cannot be built for ${targetName}.`);
  }

  // Bun stops with an error when something is missing.
  await build({ entrypoints: [DESK_SOURCE], minify: true, plugins: [WITHOUT_COMPILER], compile: { target: bunTarget.value, outfile: outputPath } });
}
