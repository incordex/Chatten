/**
 * Compiles the cabinet contract and writes its bytecode into a source file, so that Chatten does not need the compiler.
 */

// The compiler comes from Incordex.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { encodeContractModule } from "@incordex/temperature-bytecode";
import { compileContractFile } from "@incordex/temperature-compiler";
import { convertBytesToHexadecimal } from "@incordex/primitives";

/** The contract. */
export const CABINET_SOURCE_PATH = fileURLToPath(new URL("../contract/cabinet.ts", import.meta.url));

/** The file to write. */
const BYTECODE_PATH = fileURLToPath(new URL("../source/cabinet-bytecode.ts", import.meta.url));

/**
 * Compiles the cabinet.
 *
 * @returns The bytecode as hexadecimal digits.
 */
export function compileCabinet(): string {

  // The result is the same on every computer.
  return convertBytesToHexadecimal(encodeContractModule(compileContractFile(CABINET_SOURCE_PATH)));
}

// The test only imports the function above.
if (import.meta.main) {

  // Write a complete source file.
  writeFileSync(
    BYTECODE_PATH,
    `/**\n * The compiled cabinet contract. \`bun run compile-cabinet\` writes this file.\n */\n\n/** The bytecode as hexadecimal digits. */\nexport const CABINET_BYTECODE = "${compileCabinet()}";\n`,
  );
}
