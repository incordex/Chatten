/**
 * What the windows know about the own node, and what they can change there.
 *
 * The node is the Lite Client of Incordex. It checks every block, and keeps only what the own person and the buddies have saved.
 */

/** The choices about the own node. They belong to the computer and not to a screen name. */
export interface NodeSettings {

  /** Whether the node runs. */
  readonly isSwitchedOn: boolean;

  /** The name of the computer with a full node that answers light clients. */
  readonly lightHost: string;

  /** The port of this full node for light clients. */
  readonly lightPort: number;

  /** The most space for held data. */
  readonly spaceInMegabytes: number;

  /** Whether others can fetch held data from this computer. */
  readonly isSharing: boolean;

  /** The port for others. */
  readonly sharingPort: number;
}

/**
 * How the node is.
 *
 * - `off`: nobody wants it.
 * - `starting`: it does not answer yet.
 * - `lonely`: it finds no full node.
 * - `catching-up`: it looks for data in older blocks, or data is still missing.
 * - `ready`: everything is here.
 * - `stopped`: it has ended by accident, and starts again after a pause.
 */
export type NodeState = "off" | "starting" | "lonely" | "catching-up" | "ready" | "stopped";

/** What is held for one person. */
export interface HeldPersonView {

  /** The screen name. */
  readonly screenName: string;

  /** Whether this is the person at this computer. */
  readonly isOwn: boolean;

  /** How many bytes are here. */
  readonly heldByteLength: number;

  /** How many pieces were found, but are not here yet. */
  readonly missingPieceCount: number;
}

/** The deposit of the own node, and what it has won. All amounts are texts for people. */
export interface RewardView {

  /** The screen name to which the deposit belongs, or an empty text without a deposit. */
  readonly ownerName: string;

  /** How many coins the person wants to deposit. */
  readonly wantedText: string;

  /** How many coins are deposited right now. */
  readonly depositedText: string;

  /** Whether the deposit is as large as the person wants it. */
  readonly isSettled: boolean;

  /** How many coins were won so far. */
  readonly earnedText: string;

  /** How many coins the deposit wins on an average day. */
  readonly dailyText: string;

  /** How often the deposit has won. */
  readonly winCount: number;

  /** Of how many recent blocks the node keeps its part. */
  readonly keptBlockCount: number;

  /** Of how many recent blocks it should be. */
  readonly neededBlockCount: number;

  /** Whether held data takes part in the draws too. */
  readonly isEarningWithHeldData: boolean;

  /** How many held pieces take part right now. */
  readonly answeredPieceCount: number;

  /** What another computer of the same person has deposited, or an empty text. */
  readonly foundText: string;

  /** What the node says about a problem with the deposit, or an empty text. */
  readonly problemText: string;
}

/** The own node. */
export interface NodeView {

  /** How the node is. */
  readonly state: NodeState;

  /** The choices. */
  readonly settings: NodeSettings;

  /** The newest known block. */
  readonly blockHeight: number;

  /** The last block in which the node has looked for data. */
  readonly searchedHeight: number;

  /** How many bytes are here for everybody. */
  readonly heldByteLength: number;

  /** Whether something was left out because of the space. */
  readonly isSpaceUsedUp: boolean;

  /** What the node says about its problem, or an empty text. */
  readonly problemText: string;

  /** Everybody on the buddy list, and the own person first. */
  readonly people: readonly HeldPersonView[];

  /** Whether data lies on this computer that can be deleted, because the node is off and has no deposit. */
  readonly hasUnusedData: boolean;

  /** The deposit and its rewards. */
  readonly rewards: RewardView;
}

/** Changes the choices about the own node. */
export interface ChangeNodeSettingsCommand {

  /** Identifies this command. */
  readonly kind: "change-node-settings";

  /** The new choices. */
  readonly nodeSettings: NodeSettings;
}

/** Changes how many coins the own node has as its deposit. */
export interface ChangeDepositCommand {

  /** Identifies this command. */
  readonly kind: "change-deposit";

  /** The wanted total in coins, as typed. "0" takes everything back. */
  readonly amountText: string;
}

/** Decides whether held data takes part in the draws too. */
export interface ChangeHeldDataEarningCommand {

  /** Identifies this command. */
  readonly kind: "change-held-data-earning";

  /** Whether the person wants it. Every such win shows everybody one held piece. */
  readonly isWanted: boolean;
}

/** Deletes everything that the node has kept. It only works while the node is off. */
export interface DeleteNodeDataCommand {

  /** Identifies this command. */
  readonly kind: "delete-node-data";
}
