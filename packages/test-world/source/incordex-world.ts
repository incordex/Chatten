/**
 * Runs an Incordex node inside of this process. It mines quickly and forgets everything at the end.
 */

// The node consists of the modules of Incordex.
import { DEVELOPMENT_NETWORK_PARAMETERS } from "@incordex/chain";
import { TypeScriptContractEngine } from "@incordex/contract-engine";
import { DEFAULT_LIGHT_SERVER_LIMITS, LightServer } from "@incordex/light-server";
import { DEFAULT_NETWORK_LIMITS, PeerNetwork } from "@incordex/networking";
import { createDefaultDependencies, IncordexNode } from "@incordex/node";
import { openNodeInterface } from "@incordex/node-interface";
import { generateNodeIdentity } from "@incordex/secure-transport";
import { MemoryBlockStore } from "@incordex/storage";
import { decodeAddress } from "@incordex/wallet";

/** The computer on which everything runs. */
export const LOCAL_HOST = "127.0.0.1";

/** Lets the operating system choose a free port. */
const ANY_PORT = 0;

/** The pause between two blocks. */
const BLOCK_PAUSE_IN_MILLISECONDS = 700;

/** More attempts than any development block needs. */
const MAXIMUM_ATTEMPT_COUNT = 100_000;

/** Nobody receives the rewards yet. */
const NO_ADDRESS = "";

/** Two networks almost never choose the same of so many seconds. */
const LONGEST_HEAD_START_IN_SECONDS = 100_000;

/** A running node. */
export interface IncordexWorld {

  /** The port for wallets. */
  readonly port: number;

  /** The port for light clients. */
  readonly lightPort: number;

  /** Decides who receives the rewards. Without an address, no blocks are mined. */
  readonly mineFor: (address: string) => void;

  /** Ends the node. */
  readonly close: () => void;
}

/**
 * Creates a clock on which every block is as far from the last one as it should be.
 *
 * @returns The clock.
 */
function createSteppingClock(): () => bigint {

  // Two networks never begin in the same second, so their first blocks are different.
  const headStart = BigInt(Math.floor(Math.random() * LONGEST_HEAD_START_IN_SECONDS));

  // Start shortly after the time of the first block.
  let currentTime = DEVELOPMENT_NETWORK_PARAMETERS.genesisTimestampInSeconds + headStart;

  // Every reading takes some time.
  return () => {

    // Move the clock forward, so that the difficulty stays low.
    currentTime += DEVELOPMENT_NETWORK_PARAMETERS.blockSpacingInSeconds;

    // Return the new time.
    return currentTime;
  };
}

/**
 * Starts a node.
 *
 * @returns The running node.
 */
export async function startIncordexWorld(): Promise<IncordexWorld> {

  // Keep the engine for questions about contracts.
  const contractEngine = new TypeScriptContractEngine();

  // The blocks stay in memory.
  const node = new IncordexNode({ ...createDefaultDependencies(DEVELOPMENT_NETWORK_PARAMETERS, new MemoryBlockStore()), readCurrentTime: createSteppingClock(), contractEngine });

  // The node has no connections, but it needs the network for new transactions.
  const network = new PeerNetwork(node, { ...DEFAULT_NETWORK_LIMITS, report: () => {} });

  // Open the port.
  const listener = await openNodeInterface({ host: LOCAL_HOST, port: ANY_PORT }, { node, network, contractEngine });

  // Light clients get proofs in place of the whole chain.
  const lightServer = new LightServer({ node, network, contractEngine }, { ...DEFAULT_LIGHT_SERVER_LIMITS, identity: generateNodeIdentity(), report: () => {} });

  // Open their port too.
  const lightPort = await lightServer.listen({ host: LOCAL_HOST, port: ANY_PORT });

  // Wait for an address before mining.
  let miningAddress = NO_ADDRESS;

  // Mine one block after every pause.
  const miningTimer = setInterval(() => {

    // The rewards need an owner.
    if (miningAddress !== NO_ADDRESS) {

      // Mine a block with everything that is waiting.
      node.mineBlock(decodeAddress(miningAddress), MAXIMUM_ATTEMPT_COUNT);
    }
  }, BLOCK_PAUSE_IN_MILLISECONDS);

  // Hand out only what others need.
  return {
    port: listener.port,
    lightPort,
    mineFor: (address) => {

      // The next block belongs to this address.
      miningAddress = address;
    },
    close: () => {

      // Stop mining.
      clearInterval(miningTimer);

      // Close the port.
      listener.close();

      // Close the other one.
      lightServer.close();
    },
  };
}
