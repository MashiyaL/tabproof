/** The interface both ledger modes implement, plus the action inputs. */

import type { Hex, LedgerSnapshot, SignedVoucher, Voucher } from './types';

export interface SignVoucherInput {
  supplier: Hex;
  /** Defaults to 1 AVAX so a demo click always does something sensible. */
  amount?: bigint;
  /** Defaults to the next serial the contract would accept. */
  number?: number;
  /** Defaults to the previous running total plus this voucher's amount. */
  runningTotal?: bigint;
}

export interface EquivocationProof {
  a: SignedVoucher;
  b: SignedVoucher;
}

/** Everything an app may do. Every action refreshes the snapshot when it returns. */
export interface LedgerActions {
  /**
   * Open a tab with the given bond in wei. Without an amount it uses the mode's
   * default (small on a live chain, the demonstration's five AVAX). Throws
   * while another tab is live or the bond is below the contract's minimum.
   */
  openTab(bond?: bigint): Promise<void>;
  /** Add the given amount to the current tab's bond, or the mode's default. */
  topUp(amount?: bigint): Promise<void>;
  /** Sign a voucher off chain. Defaults: 1 AVAX to the first demo supplier. */
  signVoucher(input?: SignVoucherInput): Promise<SignedVoucher>;
  /** Redeem the given voucher, or the last one signed this session. */
  redeem(voucher?: SignedVoucher): Promise<void>;
  /**
   * Prove a double-signed serial and slash the bond. With no proof, uses the
   * conflicting pair this session signed, or the pair the demo recorded.
   */
  reportEquivocation(proof?: EquivocationProof): Promise<void>;
  /** Start the close grace window. */
  requestClose(): Promise<void>;
  /** Take back the unspent bond, once the window (or an unused tab) allows it. */
  withdrawRemainder(): Promise<void>;
  /** Start over. In demo mode this rebuilds the deterministic ledger. */
  reset(): Promise<void>;
}

export interface LedgerBackend extends LedgerActions {
  readonly mode: 'chain' | 'demo';
  snapshot(): Promise<LedgerSnapshot>;
  /** Sign with the built-in burner key instead of a wallet (no-wallet path). */
  signWithLocalKey(voucher: Voucher): Promise<SignedVoucher>;
}

export function emptySnapshot(trader: Hex | null = null): LedgerSnapshot {
  return {
    tabId: null,
    trader,
    traderBalance: null,
    bond: 0n,
    paidOut: 0n,
    lastNumber: 0,
    lastRunningTotal: 0n,
    closeRequestedAt: 0,
    closeGraceSeconds: 600,
    slashed: false,
    settled: false,
    vouchers: [],
    events: [],
    equivocation: null,
  };
}
