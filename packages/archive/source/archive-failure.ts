/**
 * The problems that can happen between Chatten and an Incordex node.
 */

/** What kind of problem it is. */
export type ArchiveFailureKind = "unreachable" | "refused" | "not-enough-coins";

/** Reports that a node cannot do what it was asked for. */
export class ArchiveFailure extends Error {

  /** The name that identifies this kind of error in logs. */
  override readonly name = "ArchiveFailure";

  /** What kind of problem it is. */
  readonly kind: ArchiveFailureKind;

  /**
   * Creates the report.
   *
   * @param kind What kind of problem it is.
   * @param explanation A text for people.
   */
  constructor(kind: ArchiveFailureKind, explanation: string) {

    // The native error keeps the text.
    super(explanation);

    // Keep the kind for the program.
    this.kind = kind;
  }
}
