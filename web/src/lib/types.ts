/**
 * The shape of everything the TabProof front ends render.
 *
 * These types are the contract between this shell and the two app directories
 * that replace `apps/aurora` and `apps/bank` later: both modes (live chain and
 * in-browser demo) produce exactly these values, so an app never has to know
 * which mode it is running in.
 */

export type Hex = `0x${string}`;

/** On-chain state of one tab. Matches `TabProof.Tab` in the contract. */
export interface TabState {
  tabId: Hex;
  trader: Hex;
  /** Bond locked by the trader, in wei. */
  bond: bigint;
  /** Everything paid out to suppliers so far, in wei. */
  paidOut: bigint;
  /** Highest serial the contract has accepted. */
  lastNumber: number;
  /** Running total recorded with that voucher, in wei. */
  lastRunningTotal: bigint;
  /** Unix seconds when the trader asked to close, 0 when they have not. */
  closeRequestedAt: number;
  /** The grace window this deployment actually enforces, in seconds. */
  closeGraceSeconds: number;
  slashed: boolean;
  settled: boolean;
}

/** A payment promise, exactly the EIP-712 message the trader signs. */
export interface Voucher {
  tabId: Hex;
  number: number;
  amount: bigint;
  runningTotal: bigint;
  supplier: Hex;
}

/** A voucher together with the signature over it. */
export interface SignedVoucher {
  voucher: Voucher;
  signature: Hex;
  signer: Hex;
  /** EIP-712 digest of the voucher. */
  digest: Hex;
}

/**
 * What happened to a voucher in this tab.
 * - signed: exists off chain, not presented yet
 * - redeemed: paid by the contract
 * - rejected: presented and refused (for example a stale serial)
 * - conflicted: the trader double-signed this serial
 */
export type VoucherStatus = 'signed' | 'redeemed' | 'rejected' | 'conflicted';

export interface VoucherRecord extends SignedVoucher {
  status: VoucherStatus;
  /** Unix seconds when it was redeemed, null while it has not been. */
  redeemedAt: number | null;
  /** Short human note, for example why it was rejected. */
  note: string | null;
}

/** The six things the contract can emit, plus a UI-only rejection notice. */
export type TabEventType =
  | 'TabOpened'
  | 'TabToppedUp'
  | 'VoucherRedeemed'
  | 'TabSlashed'
  | 'CloseRequested'
  | 'RemainderWithdrawn'
  | 'VoucherRejected';

export interface TabEvent {
  id: string;
  type: TabEventType;
  /** Unix seconds. */
  at: number;
  actor: Hex | null;
  /** Wei amount attached to the event, when there is one. */
  amount: bigint | null;
  number: number | null;
  supplier: Hex | null;
  detail: string;
  txHash: Hex | null;
}

/** The proof that a trader signed two different vouchers with one serial. */
export interface EquivocationRecord {
  number: number;
  detectedAt: number;
  suppliers: [Hex, Hex];
  /** Null in chain mode, where only the shipment totals are logged. */
  voucherHashes: [Hex, Hex] | null;
  /** The signatures themselves, when this session holds them. */
  proofA: SignedVoucher | null;
  proofB: SignedVoucher | null;
  reported: boolean;
  finder: Hex | null;
  supplierAPaid: bigint;
  supplierBPaid: bigint;
  finderFee: bigint;
}

/**
 * Everything one screen needs. `tabId` and `trader` are null until the first
 * tab exists, so an app can render an empty state without guessing.
 */
export interface LedgerSnapshot {
  tabId: Hex | null;
  trader: Hex | null;
  /**
   * What the trader still holds outside the bond, in wei: the wallet's balance
   * on the chain in live mode, the burner's virtual balance in the demo. Null
   * while it cannot be read, so a plate can stay silent rather than lie.
   */
  traderBalance: bigint | null;
  bond: bigint;
  paidOut: bigint;
  lastNumber: number;
  lastRunningTotal: bigint;
  closeRequestedAt: number;
  closeGraceSeconds: number;
  slashed: boolean;
  settled: boolean;
  vouchers: VoucherRecord[];
  events: TabEvent[];
  equivocation: EquivocationRecord | null;
}
