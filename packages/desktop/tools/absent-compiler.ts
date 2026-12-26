/**
 * Stands in for the compiler of contracts in the finished program.
 *
 * The node shares files with the wallet of Incordex, and the wallet can compile contracts. Chatten never does that while
 * it runs. The real compiler looks for its files at the start, does not find them in the finished program, and stops it.
 */

/**
 * Refuses to compile a contract.
 *
 * @returns Never.
 */
export function compileContractFile(): never {

  // Nothing in Chatten comes here.
  throw new Error("This program cannot compile contracts.");
}
