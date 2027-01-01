/**
 * Looks after the deposit with which the own node wins coins.
 *
 * The deposit has a wallet of its own, which grows out of the same recovery words. Its key lies open on this computer
 * while the node runs, so it never holds more than the deposit and a little for fees. Everything else becomes postage.
 */

// The wallets, the node and the postman.
import { type ArchiveClient, ArchiveFailure, formatCoins, NO_COINS, parseCoins } from "@chatten/archive";
import type { TextValues } from "@chatten/desk-protocol";
import type { DepositReport, NodeKeeper } from "@chatten/node-keeper";
import { convertBytesToHexadecimal } from "@incordex/primitives";
import { computePublicKeyHash } from "@incordex/transactions";
import { spendingSignatureScheme } from "@incordex/cryptography";
import type { Postman } from "./postman.ts";

/** The smallest deposit that Incordex accepts. This is one coin. */
const SMALLEST_DEPOSIT = 1_000_000_000n;

/** What the wallet of the deposit has on top for fees. This is a hundredth of a coin. */
const FEE_RESERVE = 10_000_000n;

/** Wins become postage when they are at least five hundredths of a coin, so that the fee does not matter. */
const COLLECTED_AMOUNT = 50_000_000n;

/** After so many blocks, the chain shows what became of a transaction. */
const PATIENCE_IN_BLOCKS = 2;

/** The height before the first block, and before the first transaction. */
const NO_HEIGHT = 0;

/** Nobody, or nothing to say. */
const NO_TEXT = "";

/** What the keeper needs. */
export interface DepositKeeperOptions {

  /** The screen name to which the deposit belongs. */
  readonly ownerName: string;

  /** The key that owns the deposit. */
  readonly secretKey: Uint8Array;

  /** Reads and moves coins. */
  readonly client: Pick<ArchiveClient, "readPurse" | "collectCoins">;

  /** Pays out of the postage. */
  readonly postman: Pick<Postman, "readView" | "sumGifts" | "sendGift">;

  /** Runs the node. */
  readonly nodeKeeper: Pick<NodeKeeper, "readDepositOwner" | "readDeposit" | "changeDeposit" | "changeHeldDataEarning" | "forgetDeposit">;

  /** Something needs the attention of the person. */
  readonly handleNotice: (text: string, values: TextValues) => void;

  /** Something in the windows is outdated. */
  readonly handleChange: () => void;
}

/** Fills the wallet of the deposit, and empties it again. */
export class DepositKeeper {

  /** The parts. */
  private readonly options: DepositKeeperOptions;

  /** The owner hash of the wallet. */
  private readonly walletOwner: string;

  /** What another computer of the same person has deposited. */
  private foundAmount = NO_COINS;

  /** Whether the chain was asked for a deposit of another computer. */
  private isSearched = false;

  /** Whether a question or a transaction is on its way. */
  private isBusy = false;

  /** The block at which coins were moved most recently. */
  private movedAtHeight = NO_HEIGHT;

  /**
   * Prepares the keeper.
   *
   * @param options The parts.
   */
  constructor(options: DepositKeeperOptions) {

    // Nothing happens before the first look.
    this.options = options;

    // The postage goes there.
    this.walletOwner = convertBytesToHexadecimal(computePublicKeyHash(spendingSignatureScheme.derivePublicKey(options.secretKey)));
  }

  /**
   * Tells what another computer has deposited.
   *
   * @returns The amount in coins, or an empty text.
   */
  readFoundText(): string {

    // A deposit on this computer is shown in another way.
    return this.foundAmount > NO_COINS && this.options.nodeKeeper.readDepositOwner() === NO_TEXT ? formatCoins(this.foundAmount) : NO_TEXT;
  }

  /**
   * Changes the deposit.
   *
   * @param amountText The wanted total in coins, as typed. Zero takes everything back.
   * @returns A promise that resolves when the node knows the wish.
   */
  async changeDeposit(amountText: string): Promise<void> {

    // Read what the person has typed.
    const amount = parseCoins(amountText);

    // Another name can have a deposit on the same computer.
    const isOwn = this.isOwnDeposit() || this.options.nodeKeeper.readDepositOwner() === NO_TEXT;

    // The window shows no fields in this case.
    if (!isOwn) {

      // Leave the other deposit alone.
      return;
    }

    // An empty field is not the wish to take everything back.
    if (amount < SMALLEST_DEPOSIT && amountText !== formatCoins(NO_COINS)) {

      // Explain the rule.
      this.options.handleNotice("A deposit needs at least one whole coin.", {});
    } else if (amount === NO_COINS || (await this.fillWallet(amount))) {

      // The node does the rest.
      this.options.nodeKeeper.changeDeposit(this.options.ownerName, this.options.secretKey, amount);
    }
  }

  /**
   * Decides whether held data takes part in the draws too.
   *
   * @param isWanted Whether the person wants it.
   * @returns Nothing.
   */
  changeHeldDataEarning(isWanted: boolean): void {

    // Only the owner of the deposit may show what is held.
    if (this.isOwnDeposit()) {

      // The node does the rest.
      this.options.nodeKeeper.changeHeldDataEarning(isWanted);
    }
  }

  /**
   * Looks whether something has to be done. This is asked after every change.
   *
   * @returns A promise that resolves afterwards.
   */
  async look(): Promise<void> {

    // One thing after the other, and nothing before the node has answered once.
    if (this.isBusy || this.options.postman.readView().blockHeight === NO_HEIGHT) {

      // Wait for the next change.
      return;
    }

    // Nothing else may start now.
    this.isBusy = true;

    // A missing node must not stop the program.
    try {

      // A new computer knows nothing about an older deposit.
      await (this.isOwnDeposit() ? this.tidyWallet() : this.searchOnce());
    } catch (failure) {

      // Every other error is a problem of this program.
      if (!(failure instanceof ArchiveFailure)) {

        // Do not hide it.
        throw failure;
      }
    } finally {

      // The next change can start something again.
      this.isBusy = false;
    }
  }

  /**
   * Tells whether the deposit on this computer belongs to this person.
   *
   * @returns True when it does.
   */
  private isOwnDeposit(): boolean {

    // Capital letters make no difference.
    return this.options.nodeKeeper.readDepositOwner().toLowerCase() === this.options.ownerName.toLowerCase();
  }

  /**
   * Pays as many coins into the wallet as the deposit needs.
   *
   * @param amount The wanted deposit in units.
   * @returns True when there is enough, or enough is on its way.
   */
  private async fillWallet(amount: bigint): Promise<boolean> {

    // Without a node, nobody knows the amounts.
    try {

      // Wins can be on their way out at this moment, although the chain still counts them.
      const isMoving = this.isBusy || this.options.postman.readView().blockHeight < this.movedAtHeight + PATIENCE_IN_BLOCKS;

      // Pay only the difference.
      const isPaid = await this.payMissingCoins(amount, isMoving);

      // Tell the person when it does not work.
      if (!isPaid) {

        // Nothing has changed.
        this.options.handleNotice("You do not have enough postage for this deposit.", {});
      }

      // The caller goes on.
      return isPaid;
    } catch (failure) {

      // Every other error is a problem of this program.
      if (!(failure instanceof ArchiveFailure)) {

        // Do not hide it.
        throw failure;
      }

      // Nothing has changed.
      this.options.handleNotice("Incordex does not answer at the moment. Please try again later.", {});

      // The caller stops.
      return false;
    }
  }

  /**
   * Sends the coins that the wallet does not have yet.
   *
   * @param amount The wanted deposit in units.
   * @param isMoving Whether wins may be on their way out of the wallet.
   * @returns False when the postage is not enough. Everything else is fine.
   */
  private async payMissingCoins(amount: bigint, isMoving: boolean): Promise<boolean> {

    // The chain knows best, also when another computer has made the deposit.
    const { freeAmount, depositedAmount } = await this.options.client.readPurse(this.options.secretKey);

    // Only the reserve stays for sure. What is paid too much becomes postage again.
    const safeAmount = isMoving && freeAmount > FEE_RESERVE ? FEE_RESERVE : freeAmount;

    // Coins on their way count too, so that a second click pays nothing twice.
    const missingAmount = amount + FEE_RESERVE - safeAmount - depositedAmount - this.options.postman.sumGifts(this.walletOwner);

    // Often, everything is there.
    return missingAmount <= NO_COINS || this.options.postman.sendGift({ receiverOwner: this.walletOwner, amount: missingAmount });
  }

  /**
   * Asks the chain once whether another computer has made a deposit, or has left coins behind.
   *
   * @returns A promise that resolves after the answer.
   */
  private async searchOnce(): Promise<void> {

    // Once for each visit is enough.
    if (!this.isSearched) {

      // Both amounts matter.
      const { depositedAmount } = await this.options.client.readPurse(this.options.secretKey);

      // The question was answered.
      this.isSearched = true;

      // The window offers to look after it here.
      this.foundAmount = depositedAmount;

      // Without a deposit, all coins of this wallet are left over from an interrupted end.
      const isMoved = depositedAmount === NO_COINS && (await this.options.client.collectCoins(this.options.secretKey, NO_COINS));

      // The windows show the find, or the new postage.
      if (isMoved || depositedAmount > NO_COINS) {

        // Draw again.
        this.options.handleChange();
      }
    }
  }

  /**
   * Moves coins that the deposit does not need, and forgets the wallet when the deposit is back.
   *
   * @returns A promise that resolves when a transaction was sent, or none is needed.
   */
  private async tidyWallet(): Promise<void> {

    // The node may just have started.
    const deposit = this.options.nodeKeeper.readDeposit();

    // Wait until the last move is in a block.
    if (deposit.isPresent && this.hasSettled(deposit.value)) {

      // Coins that have got lost on the way are sent again.
      await (deposit.value.isSettled ? this.moveFreeCoins(deposit.value) : this.helpDeposit(deposit.value));
    }
  }

  /**
   * Tells whether nothing is on its way any more.
   *
   * @param deposit What the node knows.
   * @returns True when the amounts can be trusted.
   */
  private hasSettled(deposit: DepositReport): boolean {

    // The node must know at least the blocks that the postman knows.
    const isUpToDate = deposit.blockHeight >= this.options.postman.readView().blockHeight;

    // Both directions count.
    return isUpToDate && this.options.postman.sumGifts(this.walletOwner) === NO_COINS && deposit.blockHeight >= this.movedAtHeight + PATIENCE_IN_BLOCKS;
  }

  /**
   * Moves coins out of the wallet when the deposit is as it should be.
   *
   * @param deposit What the node knows.
   * @returns A promise that resolves when a transaction was sent, or none is needed.
   */
  private async moveFreeCoins(deposit: DepositReport): Promise<void> {

    // The end of a deposit is something else than a win.
    await (deposit.wantedAmount === NO_COINS ? this.endDeposit(deposit) : this.collectWins(deposit));
  }

  /**
   * Sends what is missing when the node cannot fulfil the wish. The person has agreed to the whole amount already.
   *
   * @param deposit What the node knows.
   * @returns A promise that resolves when the missing coins are on their way, or none are needed.
   */
  private async helpDeposit(deposit: DepositReport): Promise<void> {

    // Mostly, the node is only waiting for a block.
    if (deposit.hasProblem && deposit.wantedAmount > NO_COINS) {

      // Nothing else is moving. Without postage, a later look tries again.
      await this.payMissingCoins(deposit.wantedAmount, false);

      // Wait for the block.
      this.movedAtHeight = deposit.blockHeight;
    }
  }

  /**
   * Turns wins into postage.
   *
   * @param deposit What the node knows.
   * @returns A promise that resolves when a transaction was sent, or none is needed.
   */
  private async collectWins(deposit: DepositReport): Promise<void> {

    // Small wins wait for others.
    if (deposit.freeAmount >= FEE_RESERVE + COLLECTED_AMOUNT && (await this.options.client.collectCoins(this.options.secretKey, FEE_RESERVE))) {

      // Wait for the block.
      this.movedAtHeight = deposit.blockHeight;
    }
  }

  /**
   * Brings back everything, and then takes the key away from the node.
   *
   * @param deposit What the node knows.
   * @returns A promise that resolves when a transaction was sent, or the key is gone.
   */
  private async endDeposit(deposit: DepositReport): Promise<void> {

    // The coins come first.
    if (await this.options.client.collectCoins(this.options.secretKey, NO_COINS)) {

      // Wait for the block.
      this.movedAtHeight = deposit.blockHeight;
    } else {

      // Only crumbs are left, which are worth less than the fee.
      this.options.nodeKeeper.forgetDeposit();
    }
  }
}
