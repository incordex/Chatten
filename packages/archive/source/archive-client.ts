/**
 * Works with cabinets on Incordex in the name of one person.
 *
 * A cabinet is found without any directory: the transaction that creates it also sends one unit to an address that
 * only grows out of the secret seed, and nobody ever spends that coin. The coin is a beacon. It names its transaction,
 * and the transaction gives the address of the cabinet.
 */

// Chatten builds its transactions from the modules of Incordex.
import type { Identity, KeyCard } from "@chatten/identity";
import { computeBlockIdentifier } from "@incordex/blocks";
import type { Coin } from "@incordex/coins";
import { encodeContractPayload } from "@incordex/contract-payload";
import { computeContractAddress, type SuccessReceipt } from "@incordex/contract-records";
import type { ContractValue } from "@incordex/temperature-values";
import { spendingSignatureScheme } from "@incordex/cryptography";
import { computeDataBlobHash } from "@incordex/data-availability";
import { computePayment } from "@incordex/fee-prices";
import type { StatusResponse, TransactionResponse } from "@incordex/interface-protocol";
import {
  ABSENT,
  areBytesEqual,
  convertBytesToHexadecimal,
  convertHexadecimalToBytes,
  createPresent,
  type Optional,
  sumAmounts,
} from "@incordex/primitives";
import { computeBlobStorageFee, computeTransactionIdentifier, type ContractCall, type DataCommitment, NO_DESCRIPTION, type TransactionOutput } from "@incordex/transactions";
import { Wallet } from "@incordex/wallet";
import { ArchiveFailure } from "./archive-failure.ts";
import { CABINET_MODULE, type CabinetQuestion, createDeployment, createFilling, createQuestion, type PayloadFactory } from "./cabinet-calls.ts";
import type { NodeConnection } from "./node-connection.ts";

/** The height of the first block that somebody has mined. */
const FIRST_MINED_HEIGHT = 1;

/** The value of the beacon coin. One unit is the smallest possible coin. */
const BEACON_AMOUNT = 1n;

/** The number of hexadecimal digits in the name of a drawer. */
const SLOT_TEXT_LENGTH = 64;

/** A drawer that nobody uses. It only serves for finding out a price. */
const ANY_SLOT = "0".repeat(SLOT_TEXT_LENGTH);

/** The cabinet is the first and only contract call of its transaction. */
const CABINET_CALL_INDEX = 0;

/** What a miner receives on top of the price of the work. */
const MINER_TIP = 1_000n;

/** What a transaction with one page weighs besides its signature. */
const PLAIN_TRANSACTION_BYTE_LENGTH = 600;

/** The work limit gets one part in this number on top, because the state can change before the call runs. */
const GAS_RESERVE_DIVISOR = 4n;

/** No coins go to a contract. */
const NO_DEPOSIT = 0n;

/** What an empty drawer contains. */
const EMPTY_DRAWER = "";

/** Moving coins is only worth it when much more arrives than the fee. Prices can also rise in the meantime. */
const FEE_RESERVE_FACTOR = 5n;

/** The network on which a wallet only shows its address. */
const ANY_NETWORK_NAME = "";

/** A page to keep. */
export interface PageToKeep {

  /** The name of the drawer. */
  readonly slot: string;

  /** The sealed page. */
  readonly sealedPage: Uint8Array;
}

/** A page that Incordex keeps. */
export interface KeptPage {

  /** The sealed page. */
  readonly sealedPage: Uint8Array;

  /** The block with the page. */
  readonly blockHeight: number;
}

/** Coins for somebody else. */
export interface PostageGift {

  /** The owner hash of the receiver. */
  readonly receiverOwner: string;

  /** The amount in units. */
  readonly amount: bigint;
}

/** A contract call whose price is known. */
interface PricedCall {

  /** The call. */
  readonly call: ContractCall;

  /** The price of its work. */
  readonly gasFee: bigint;
}

/** What another wallet of the person has. */
export interface PurseBalance {

  /** The coins that can be spent, in units. */
  readonly freeAmount: bigint;

  /** The coins in deposits, in units. */
  readonly depositedAmount: bigint;
}

/** What one transaction should do. */
interface TransactionPlan {

  /** The payments to others. */
  readonly payments: readonly TransactionOutput[];

  /** The data to keep. */
  readonly dataBlobs: readonly Uint8Array[];

  /** The contract calls. */
  readonly payloadFactories: readonly PayloadFactory[];
}

/**
 * Compares two coins by age.
 *
 * @param leftCoin The first coin.
 * @param rightCoin The second coin.
 * @returns A negative number when the first coin is older.
 */
function compareByAge(leftCoin: Coin, rightCoin: Coin): number {

  // Lower blocks are older.
  return leftCoin.createdAtHeight - rightCoin.createdAtHeight;
}

/**
 * Sorts coins by age.
 *
 * @param coins The coins.
 * @returns The coins with the oldest first.
 */
function sortByAge(coins: readonly Coin[]): readonly Coin[] {

  // The real beacon is usually the oldest.
  return coins.toSorted(compareByAge);
}

/**
 * Lists the cabinets to which coins could point.
 *
 * @param coins The coins at a beacon address, with the oldest first.
 * @returns The possible addresses.
 */
function listCabinetCandidates(coins: readonly Coin[]): readonly string[] {

  // Each coin names its transaction.
  return coins.map((coin) => computeContractAddress(coin.reference.transactionIdentifier, CABINET_CALL_INDEX));
}

/**
 * Announces the data of a transaction.
 *
 * @param dataBlobs The data.
 * @returns The announcements in the same order.
 */
function createDataCommitments(dataBlobs: readonly Uint8Array[]): readonly DataCommitment[] {

  // Everybody can read a description, so the pages have none.
  return dataBlobs.map((dataBlob) => ({ contentHash: computeDataBlobHash(dataBlob), byteLength: dataBlob.length, description: NO_DESCRIPTION, streamAnnouncement: ABSENT }));
}

/**
 * Turns gifts into payments.
 *
 * @param gifts The gifts.
 * @returns The payments.
 */
function createPayments(gifts: readonly PostageGift[]): readonly TransactionOutput[] {

  // Postage is paid with ICDx, so a gift has to be ICDx as well.
  return gifts.map((gift) => ({ asset: "ICDx", amount: gift.amount, ownerPublicKeyHash: convertHexadecimalToBytes(gift.receiverOwner) }));
}

/**
 * Takes the sealed pages out of a list.
 *
 * @param pages The pages.
 * @returns The bytes to keep.
 */
function listSealedPages(pages: readonly PageToKeep[]): readonly Uint8Array[] {

  // The drawers are handled by the contract calls.
  return pages.map((page) => page.sealedPage);
}

/**
 * Prepares the contract calls for pages.
 *
 * @param cabinetAddress The cabinet.
 * @param pages The pages.
 * @returns The calls in the same order.
 */
function createFillings(cabinetAddress: string, pages: readonly PageToKeep[]): readonly PayloadFactory[] {

  // The hash connects the drawer with the page.
  return pages.map((page) => createFilling(cabinetAddress, page.slot, convertBytesToHexadecimal(computeDataBlobHash(page.sealedPage))));
}

/**
 * Takes the calls out of a list with prices.
 *
 * @param pricedCalls The calls with their prices.
 * @returns The calls.
 */
function listCalls(pricedCalls: readonly PricedCall[]): readonly ContractCall[] {

  // The prices go to the miner instead.
  return pricedCalls.map((pricedCall) => pricedCall.call);
}

/**
 * Adds up the prices of calls.
 *
 * @param pricedCalls The calls with their prices.
 * @returns The total price.
 */
function sumGasFees(pricedCalls: readonly PricedCall[]): bigint {

  // Only the prices matter.
  return sumAmounts(pricedCalls.map((pricedCall) => pricedCall.gasFee));
}

/**
 * Computes what a transaction with one page costs besides the page itself.
 *
 * @param status The state of the network with its prices.
 * @returns The price in units.
 */
function computeSignatureFee(status: StatusResponse): bigint {

  // The signature stays forever too.
  return computePayment(BigInt(PLAIN_TRANSACTION_BYTE_LENGTH + spendingSignatureScheme.publicKeyByteLength + spendingSignatureScheme.signatureByteLength), status.highestStoragePrice);
}

/** Works with cabinets in the name of one person. */
export class ArchiveClient {

  /** The readable address for receiving coins. */
  readonly walletAddress: string;

  /** The person who pays. */
  private readonly identity: Identity;

  /** Answers questions and accepts transactions. */
  private readonly connection: NodeConnection;

  /**
   * Creates a client.
   *
   * @param identity The person who pays.
   * @param connection Answers questions and accepts transactions.
   */
  constructor(identity: Identity, connection: NodeConnection) {

    // Keep the keys for signing.
    this.identity = identity;

    // Keep the way to the node.
    this.connection = connection;

    // The address is the same on every network.
    this.walletAddress = this.openWallet(ANY_NETWORK_NAME).address;
  }

  /**
   * Chooses the node for the next questions.
   *
   * @param knownHeight The newest block that is known.
   * @param hasFailed Whether the present node did not answer.
   * @returns Nothing.
   */
  chooseNode(knownHeight: number, hasFailed: boolean): void {

    // The connection knows all nodes.
    this.connection.chooseNode(knownHeight, hasFailed);
  }

  /**
   * Reads the state and the prices of the network.
   *
   * @returns The state.
   */
  readStatus(): Promise<StatusResponse> {

    // The node answers directly.
    return this.connection.ask({ kind: "status-request" }, "status");
  }

  /**
   * Finds out which chain the node follows. Two chains can have the same name and the same rules, but never the same first mined block.
   *
   * @returns The identifier of that block, or an absent value while there is none.
   */
  async identifyChain(): Promise<Optional<string>> {

    // The block at the very start is written into the program, so the one behind it tells more.
    const { block } = await this.connection.ask({ kind: "block-request", blockHeight: FIRST_MINED_HEIGHT }, "block");

    // Compute the identifier here.
    return block.isPresent ? createPresent(convertBytesToHexadecimal(computeBlockIdentifier(block.value.header))) : ABSENT;
  }

  /**
   * Reads how many coins the person can spend right now.
   *
   * @returns The amount in units.
   */
  async readBalance(): Promise<bigint> {

    // The node adds the coins up.
    const answer = await this.connection.ask({ kind: "coin-request", ownerPublicKeyHash: convertHexadecimalToBytes(this.identity.keyCard.walletOwner) }, "coins");

    // The chain exchanges one coin for the other at any time, so the total matters.
    return answer.spendableBalance.icd + answer.spendableBalance.icdx;
  }

  /**
   * Reads what another wallet of the person has.
   *
   * @param secretKey The key of the wallet.
   * @returns The amounts.
   */
  async readPurse(secretKey: Uint8Array): Promise<PurseBalance> {

    // The owner follows from the key.
    const { spendableBalance, depositedAmount } = await this.connection.ask({ kind: "coin-request", ownerPublicKeyHash: this.openWallet(ANY_NETWORK_NAME, secretKey).publicKeyHash }, "coins");

    // Both kinds of coins are worth the same.
    return { freeAmount: spendableBalance.icd + spendableBalance.icdx, depositedAmount };
  }

  /**
   * Moves the coins of another wallet of the person into the one that pays for postage.
   *
   * @param secretKey The key of the other wallet.
   * @param keptAmount What stays there, in units.
   * @returns True when coins are on their way, and false when there are too few for it.
   */
  async collectCoins(secretKey: Uint8Array, keptAmount: bigint): Promise<boolean> {

    // Read what is there.
    const { freeAmount } = await this.readPurse(secretKey);

    // Read the prices.
    const status = await this.readStatus();

    // The change goes back to the other wallet.
    const feeReserve = FEE_RESERVE_FACTOR * (computeSignatureFee(status) + MINER_TIP);

    // This much can move.
    const movedAmount = freeAmount - keptAmount - feeReserve;

    // A tiny amount is not worth its fee.
    if (movedAmount <= feeReserve) {

      // Leave it there.
      return false;
    }

    // Pay to the own wallet.
    await this.sendTransaction({ payments: createPayments([{ receiverOwner: this.identity.keyCard.walletOwner, amount: movedAmount }]), dataBlobs: [], payloadFactories: [] }, secretKey);

    // The next block brings them.
    return true;
  }

  /**
   * Reads what happened to a transaction.
   *
   * @param transactionIdentifier The identifier of the transaction.
   * @returns Where the transaction is.
   */
  readTransaction(transactionIdentifier: Uint8Array): Promise<TransactionResponse> {

    // The node answers directly.
    return this.connection.ask({ kind: "transaction-request", transactionIdentifier }, "transaction");
  }

  /**
   * Follows the beacon of a person to their cabinet.
   *
   * @param card The card of the person.
   * @returns The address of the cabinet, or an absent value when there is none yet.
   */
  async findCabinet(card: KeyCard): Promise<Optional<string>> {

    // The beacon coin is never spent, so it is always in the list.
    const { coins } = await this.connection.ask({ kind: "coin-request", ownerPublicKeyHash: convertHexadecimalToBytes(card.beaconOwner) }, "coins");

    // Anybody can send coins to the beacon, so every coin has to be checked.
    return this.findGenuineCabinet(listCabinetCandidates(sortByAge(coins)), card);
  }

  /**
   * Reads a page.
   *
   * @param cabinetAddress The cabinet.
   * @param slot The name of the drawer.
   * @returns The page, or an absent value when the drawer is empty.
   */
  async readPage(cabinetAddress: string, slot: string): Promise<Optional<KeptPage>> {

    // Look into the drawer.
    const contentHash = await this.askCabinet(cabinetAddress, "readContentHash", [slot]);

    // Most questions end here, because the newest page is known already.
    if (typeof contentHash !== "string" || contentHash === EMPTY_DRAWER) {

      // Nothing is there yet.
      return ABSENT;
    }

    // Ask when the drawer was filled.
    const fillingHeight = await this.askCabinet(cabinetAddress, "readFillingHeight", [slot]);

    // Read the page itself.
    const { content } = await this.connection.ask({ kind: "data-request", contentHash: convertHexadecimalToBytes(contentHash) }, "content");

    // An owner can fill a drawer with a hash that belongs to nothing. An empty page never opens, and is skipped.
    return createPresent({ sealedPage: content.isPresent ? content.value : new Uint8Array(), blockHeight: Number(fillingHeight) });
  }

  /**
   * Creates the cabinet of the person, and lights its beacon.
   *
   * @returns The identifier of the transaction.
   */
  createCabinet(): Promise<Uint8Array> {

    // The beacon and the cabinet share one transaction.
    return this.sendTransaction({
      payments: [{ asset: "ICDx", amount: BEACON_AMOUNT, ownerPublicKeyHash: convertHexadecimalToBytes(this.identity.keyCard.beaconOwner) }],
      dataBlobs: [],
      payloadFactories: [createDeployment()],
    });
  }

  /**
   * Puts pages into the cabinet and sends gifts, all in one transaction.
   *
   * @param cabinetAddress The cabinet of the person.
   * @param pages The pages.
   * @param gifts The gifts.
   * @returns The identifier of the transaction.
   */
  keepPages(cabinetAddress: string, pages: readonly PageToKeep[], gifts: readonly PostageGift[]): Promise<Uint8Array> {

    // Incordex keeps the content, and the cabinet makes it findable.
    return this.sendTransaction({ payments: createPayments(gifts), dataBlobs: listSealedPages(pages), payloadFactories: createFillings(cabinetAddress, pages) });
  }

  /**
   * Finds the first real cabinet of a person.
   *
   * @param candidates The possible addresses, with the oldest first.
   * @param card The card of the person.
   * @returns The address, or an absent value.
   */
  private async findGenuineCabinet(candidates: readonly string[], card: KeyCard): Promise<Optional<string>> {

    // Take the oldest candidate.
    const [candidate = EMPTY_DRAWER, ...laterCandidates] = candidates;

    // Every candidate was checked.
    if (candidate === EMPTY_DRAWER) {

      // There is no cabinet yet.
      return ABSENT;
    }

    // Go on with the next candidate when this one is a fake.
    return (await this.isGenuineCabinet(candidate, card)) ? createPresent(candidate) : this.findGenuineCabinet(laterCandidates, card);
  }

  /**
   * Tells whether a contract is the cabinet of a person.
   *
   * @param contractAddress The contract.
   * @param card The card of the person.
   * @returns True when the contract is an unchanged cabinet with the right owner.
   */
  private async isGenuineCabinet(contractAddress: string, card: KeyCard): Promise<boolean> {

    // Read the code of the contract.
    const { content } = await this.connection.ask({ kind: "code-request", contractAddress }, "content");

    // Another contract could lie about its owner.
    if (!content.isPresent || !areBytesEqual(content.value, CABINET_MODULE)) {

      // This is something else.
      return false;
    }

    // An unchanged cabinet tells the truth.
    return (await this.askCabinet(contractAddress, "readOwner", [])) === card.walletOwner;
  }

  /**
   * Asks a cabinet for free.
   *
   * @param cabinetAddress The cabinet.
   * @param question What to ask.
   * @param parameters The values for the question.
   * @returns The answer.
   */
  private async askCabinet(cabinetAddress: string, question: CabinetQuestion, parameters: readonly ContractValue[]): Promise<ContractValue> {

    // The limits belong to the network.
    const status = await this.readStatus();

    // Let the node try the call.
    const receipt = await this.simulateCall(createQuestion(cabinetAddress, question, parameters), status);

    // Only the answer matters.
    return receipt.returnedValue;
  }

  /**
   * Tries a call on the node without sending it.
   *
   * @param createPayload Creates the payload.
   * @param status The state of the network.
   * @returns The result. The promise rejects when the call would fail.
   */
  private async simulateCall(createPayload: PayloadFactory, status: StatusResponse): Promise<SuccessReceipt> {

    // Ask in the name of the person.
    const { receipt } = await this.connection.ask(
      {
        kind: "simulation-request",
        callerPublicKeyHash: convertHexadecimalToBytes(this.identity.keyCard.walletOwner),
        payload: encodeContractPayload(createPayload(status.maximumGasPerBlock)),
        depositAmount: NO_DEPOSIT,
        publishedBlobs: [],
      },
      "simulation",
    );

    // Paying for a call that fails would be a waste.
    if (receipt.status === "failed") {

      // Pass the reason on.
      throw new ArchiveFailure("refused", receipt.reason);
    }

    // Return the result with the used work.
    return receipt;
  }

  /**
   * Finds out what a call costs.
   *
   * @param createPayload Creates the payload.
   * @param status The state of the network.
   * @returns The call with its price.
   */
  private async priceCall(createPayload: PayloadFactory, status: StatusResponse): Promise<PricedCall> {

    // Try the call.
    const { usedGas } = await this.simulateCall(createPayload, status);

    // Add a reserve for changes until the call runs.
    const gasLimit = usedGas + usedGas / GAS_RESERVE_DIVISOR;

    // The whole limit has to be paid.
    return { call: { payload: encodeContractPayload(createPayload(gasLimit)), depositAmount: NO_DEPOSIT }, gasFee: computePayment(gasLimit, status.highestGasPrice) };
  }

  /**
   * Finds out what several calls cost.
   *
   * @param payloadFactories Create the payloads.
   * @param status The state of the network.
   * @returns The calls with their prices.
   */
  private priceCalls(payloadFactories: readonly PayloadFactory[], status: StatusResponse): Promise<readonly PricedCall[]> {

    // The questions can run at the same time.
    return Promise.all(payloadFactories.map((createPayload) => this.priceCall(createPayload, status)));
  }

  /**
   * Finds out what it costs to keep something forever.
   *
   * @param cabinetAddress The cabinet of the person.
   * @param byteLength The number of bytes.
   * @param partCount The number of drawers that they need.
   * @returns A promise of the price in units.
   */
  async estimatePostage(cabinetAddress: string, byteLength: number, partCount: number): Promise<bigint> {

    // Read the prices.
    const status = await this.readStatus();

    // Try to fill a drawer that nobody uses. The simulation changes nothing.
    const { gasFee } = await this.priceCall(createFilling(cabinetAddress, ANY_SLOT, ANY_SLOT), status);

    // The file itself is the largest part.
    const contentFee = computeBlobStorageFee({ contentHash: convertHexadecimalToBytes(ANY_SLOT), byteLength, description: NO_DESCRIPTION, streamAnnouncement: ABSENT }, status.highestStoragePrice);

    // Each page travels in a transaction of its own.
    const signatureFee = computeSignatureFee(status);

    // The bytes and the work are paid separately.
    return contentFee + BigInt(partCount) * (signatureFee + gasFee + MINER_TIP);
  }

  /**
   * Opens the wallet for one network.
   *
   * @param networkName The name of the network, which is part of every signature.
   * @param secretKey The key of the wallet.
   * @returns The wallet.
   */
  private openWallet(networkName: string, secretKey: Uint8Array = this.identity.walletSecretKey): Wallet {

    // The key never leaves this computer.
    return new Wallet(secretKey, networkName, spendingSignatureScheme);
  }

  /**
   * Signs a transaction and hands it to the node.
   *
   * @param plan What the transaction should do.
   * @param secretKey The key of the wallet that pays.
   * @returns The identifier of the transaction.
   */
  private async sendTransaction(plan: TransactionPlan, secretKey: Uint8Array = this.identity.walletSecretKey): Promise<Uint8Array> {

    // Read the prices.
    const status = await this.readStatus();

    // The signatures belong to one network.
    const wallet = this.openWallet(status.networkName, secretKey);

    // Ask which coins can be spent.
    const { coins } = await this.connection.ask({ kind: "coin-request", ownerPublicKeyHash: wallet.publicKeyHash }, "coins");

    // Find out what the calls cost, and whether they would work.
    const pricedCalls = await this.priceCalls(plan.payloadFactories, status);

    // The wallet reports missing coins with an error.
    const transaction = this.explainMissingCoins(() =>
      wallet.createTransaction({
        spendableCoins: coins,
        payments: plan.payments,
        dataCommitments: createDataCommitments(plan.dataBlobs),
        contractCalls: listCalls(pricedCalls),
        minerTip: sumGasFees(pricedCalls) + MINER_TIP,
        exchange: ABSENT,
        storagePrice: status.highestStoragePrice,
        transactionVersion: status.transactionVersion,
      }),
    );

    // Hand the finished transaction over.
    const answer = await this.connection.ask({ kind: "submission-request", pendingTransaction: { transaction, dataBlobs: plan.dataBlobs } }, "submission");

    // The node explains why it refuses a transaction.
    if (!answer.isAccepted) {

      // Pass the reason on.
      throw new ArchiveFailure("refused", answer.reason);
    }

    // The identifier finds the transaction later.
    return computeTransactionIdentifier(transaction);
  }

  /**
   * Turns the error of the wallet into one that the program understands.
   *
   * @param createResult Creates and signs the transaction.
   * @returns The result.
   */
  private explainMissingCoins<Result>(createResult: () => Result): Result {

    // The wallet has only this one reason to fail.
    try {

      // Create the transaction.
      return createResult();
    } catch {

      // The person has to get coins first.
      throw new ArchiveFailure("not-enough-coins", "There are not enough coins for postage.");
    }
  }
}
