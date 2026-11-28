/**
 * Demo ledger: the whole TabProof story in memory.
 *
 * It is not a mock of the UI - it re-implements the contract's rules with real
 * EIP-712 signatures over fixed burner keys, real digests, real balance
 * arithmetic and the same custom-error names. Reset returns to the same
 * deterministic starting point, so every demo run tells the same story.
 *
 * One tab at a time: opening clears the previous (settled or slashed) tab's
 * history but keeps the virtual balances.
 */

import { encodeAbiParameters, keccak256 } from 'viem';

import {
  domain,
  hashVoucher,
  recoverVoucher,
  signVoucher as signTypedVoucher,
} from '@shared/voucher.mjs';

import {
  DEMO_CHAIN_ID,
  DEMO_CLOSE_GRACE_SECONDS,
  DEMO_CONTRACT_ADDRESS,
  DEMO_DEFAULT_VOUCHER_AMOUNT,
  DEMO_FINDER,
  DEMO_FINDER_FEE_BPS,
  DEMO_MIN_BOND,
  DEMO_OPENING_BOND,
  DEMO_SUPPLIERS,
  DEMO_TOP_UP_AMOUNT,
  DEMO_TRADER,
  DEMO_TRADER_ACCOUNT,
  DEMO_TRADER_BALANCE,
} from './demoConfig';
import { formatEth } from './format';
import { ledgerError } from './errors';
import type { LedgerBackend, EquivocationProof, SignVoucherInput } from './ledger';
import type {
  EquivocationRecord,
  Hex,
  LedgerSnapshot,
  SignedVoucher,
  TabEvent,
  TabEventType,
  Voucher,
  VoucherRecord,
} from './types';

const DOMAIN = domain(DEMO_CHAIN_ID, DEMO_CONTRACT_ADDRESS);

interface DemoState {
  nonce: number;
  tabId: Hex | null;
  bond: bigint;
  paidOut: bigint;
  lastNumber: number;
  lastRunningTotal: bigint;
  closeRequestedAt: number;
  slashed: boolean;
  settled: boolean;
  vouchers: VoucherRecord[];
  events: TabEvent[];
  equivocation: EquivocationRecord | null;
  /** Virtual balances in wei, keyed by lowercase address. */
  balances: Map<string, bigint>;
  eventSeq: number;
}

const now = (): number => Math.floor(Date.now() / 1000);
const key = (address: Hex): string => address.toLowerCase();

export class DemoLedger implements LedgerBackend {
  readonly mode = 'demo' as const;

  private trader = DEMO_TRADER;
  private state: DemoState = createInitialState();

  // ------------------------------------------------------------------
  // Reads
  // ------------------------------------------------------------------

  async snapshot(): Promise<LedgerSnapshot> {
    const s = this.state;
    return {
      tabId: s.tabId,
      trader: this.trader,
      traderBalance: this.balanceOf(this.trader),
      bond: s.bond,
      paidOut: s.paidOut,
      lastNumber: s.lastNumber,
      lastRunningTotal: s.lastRunningTotal,
      closeRequestedAt: s.closeRequestedAt,
      closeGraceSeconds: DEMO_CLOSE_GRACE_SECONDS,
      slashed: s.slashed,
      settled: s.settled,
      vouchers: s.vouchers.map((record) => ({ ...record, voucher: { ...record.voucher } })),
      events: [...s.events],
      equivocation: s.equivocation ? { ...s.equivocation } : null,
    };
  }

  /** Suppliers and finder balances, handy for a demo balance strip. */
  balances(): Array<{ address: Hex; label: string; balance: bigint }> {
    return [
      { address: this.trader, label: 'Trader', balance: this.balanceOf(this.trader) },
      ...DEMO_SUPPLIERS.map((supplier) => ({
        address: supplier.address,
        label: supplier.label,
        balance: this.balanceOf(supplier.address),
      })),
      { address: DEMO_FINDER, label: 'Finder', balance: this.balanceOf(DEMO_FINDER) },
    ];
  }

  // ------------------------------------------------------------------
  // Trader actions
  // ------------------------------------------------------------------

  async openTab(bond: bigint = DEMO_OPENING_BOND): Promise<void> {
    if (this.state.tabId !== null && !this.state.slashed && !this.state.settled) {
      throw ledgerError('TabAlreadyOpen');
    }
    if (bond < DEMO_MIN_BOND) {
      throw ledgerError('BondBelowMinimum', `The minimum bond is ${formatEth(DEMO_MIN_BOND)}.`);
    }
    const traderBalance = this.balanceOf(this.trader);
    if (bond > traderBalance) {
      throw ledgerError('InsufficientDemoFunds', `This demo trader holds ${formatEth(traderBalance)}.`);
    }

    this.credit(this.trader, -bond);
    const tabId = this.nextTabId();
    this.state = {
      ...createInitialState(),
      nonce: this.state.nonce + 1,
      balances: this.state.balances,
      eventSeq: this.state.eventSeq,
      tabId,
      bond,
    };
    this.pushEvent('TabOpened', {
      actor: this.trader,
      amount: bond,
      detail: `Bond of ${formatEth(bond)} locked for this tab`,
    });
  }

  async topUp(amount: bigint = DEMO_TOP_UP_AMOUNT): Promise<void> {
    this.requireLiveTab();
    if (amount <= 0n) throw ledgerError('ZeroAmount');
    const traderBalance = this.balanceOf(this.trader);
    if (amount > traderBalance) {
      throw ledgerError('InsufficientDemoFunds', `This demo trader holds ${formatEth(traderBalance)}.`);
    }
    this.credit(this.trader, -amount);
    this.state.bond += amount;
    this.pushEvent('TabToppedUp', {
      actor: this.trader,
      amount,
      detail: `Bond topped up by ${formatEth(amount)} to ${formatEth(this.state.bond)}`,
    });
  }

  // ------------------------------------------------------------------
  // Vouchers
  // ------------------------------------------------------------------

  async signVoucher(input: SignVoucherInput): Promise<SignedVoucher> {
    const tabId = this.requireLiveTab();
    const supplier = input.supplier ?? DEMO_SUPPLIERS[0]!.address;
    const amount = input.amount ?? DEMO_DEFAULT_VOUCHER_AMOUNT;
    if (amount <= 0n) throw ledgerError('ZeroAmount');
    if (key(supplier) === key('0x0000000000000000000000000000000000000000')) {
      throw ledgerError('ZeroSupplier');
    }
    const number = input.number ?? this.state.lastNumber + 1;
    if (!Number.isInteger(number) || number <= 0) {
      throw ledgerError('VoucherSerialNotIncreasing', `Serial ${number} is not a positive integer.`);
    }
    const runningTotal = input.runningTotal ?? this.state.lastRunningTotal + amount;
    if (runningTotal > this.state.bond) {
      throw ledgerError(
        'VoucherRunningTotalExceedsBond',
        `${formatEth(runningTotal)} is above the ${formatEth(this.state.bond)} bond.`,
      );
    }
    if (this.state.paidOut + amount > this.state.bond) {
      throw ledgerError(
        'VoucherPayoutExceedsBond',
        `Only ${formatEth(this.state.bond - this.state.paidOut)} is left in the bond.`,
      );
    }

    const voucher: Voucher = { tabId, number, amount, runningTotal, supplier };
    const signed = await this.signWithLocalKey(voucher);

    const existing = this.state.vouchers.find((record) => record.digest === signed.digest);
    if (existing) return toSigned(existing);

    const record: VoucherRecord = {
      ...signed,
      status: 'signed',
      redeemedAt: null,
      note: null,
    };
    this.state.vouchers.push(record);

    const conflict = this.state.vouchers.find(
      (other) => other.voucher.number === number && other.digest !== signed.digest && other.status !== 'rejected',
    );
    if (conflict) {
      conflict.status = 'conflicted';
      record.status = 'conflicted';
      this.state.equivocation = {
        number,
        detectedAt: now(),
        suppliers: [conflict.voucher.supplier, supplier],
        voucherHashes: [conflict.digest, signed.digest],
        proofA: toSigned(conflict),
        proofB: toSigned(record),
        reported: false,
        finder: null,
        supplierAPaid: 0n,
        supplierBPaid: 0n,
        finderFee: 0n,
      };
    }

    return signed;
  }

  async signWithLocalKey(voucher: Voucher): Promise<SignedVoucher> {
    const signature = await signTypedVoucher(DEMO_TRADER_ACCOUNT, voucher, DOMAIN);
    const signer = await recoverVoucher(voucher, signature, DOMAIN);
    if (key(signer) !== key(this.trader)) {
      throw ledgerError('VoucherNotSignedByTrader', `Recovered ${signer}.`);
    }
    return {
      voucher: { ...voucher },
      signature,
      signer,
      digest: hashVoucher(voucher, DOMAIN),
    };
  }

  async redeem(voucher: SignedVoucher): Promise<void> {
    const tabId = this.requireLiveTab();
    const record = this.state.vouchers.find((entry) => entry.digest === voucher.digest);

    try {
      this.checkVoucher(voucher, tabId);
    } catch (error) {
      if (record && record.status !== 'redeemed') {
        record.status = 'rejected';
        record.note = error instanceof Error ? error.message : String(error);
      }
      this.pushEvent('VoucherRejected', {
        number: voucher.voucher.number,
        supplier: voucher.voucher.supplier,
        amount: voucher.voucher.amount,
        detail: error instanceof Error ? error.message : 'Voucher rejected',
      });
      throw error;
    }

    const { number, amount, runningTotal, supplier } = voucher.voucher;
    this.state.lastNumber = number;
    this.state.lastRunningTotal = runningTotal;
    this.state.paidOut += amount;
    this.credit(supplier, amount);

    if (record) {
      record.status = 'redeemed';
      record.redeemedAt = now();
    } else {
      this.state.vouchers.push({
        ...voucher,
        status: 'redeemed',
        redeemedAt: now(),
        note: null,
      });
    }

    this.pushEvent('VoucherRedeemed', {
      number,
      supplier,
      amount,
      detail: `${formatEth(amount)} paid to ${shortLabel(supplier)} for voucher #${number}`,
    });
  }

  async reportEquivocation(proof?: EquivocationProof): Promise<void> {
    const tabId = this.requireLiveTab();
    const recorded = this.state.equivocation;
    const a = proof?.a ?? recorded?.proofA ?? null;
    const b = proof?.b ?? recorded?.proofB ?? null;
    if (!a || !b) throw ledgerError('EquivocationNotAvailable');

    if (a.voucher.number !== b.voucher.number) throw ledgerError('EquivocationNumberMismatch');
    if (a.digest === b.digest) throw ledgerError('EquivocationSameVoucher');
    if (a.voucher.tabId !== tabId || b.voucher.tabId !== tabId) throw ledgerError('VoucherTabMismatch', 'Both vouchers must name this tab.');
    for (const signed of [a, b]) {
      const signer = await recoverVoucher(signed.voucher, signed.signature, DOMAIN);
      if (key(signer) !== key(this.trader)) throw ledgerError('VoucherNotSignedByTrader');
    }

    const remaining = this.state.bond - this.state.paidOut;
    const finderFee = (remaining * BigInt(DEMO_FINDER_FEE_BPS)) / 10_000n;
    const pot = remaining - finderFee;
    const sameSupplier = key(a.voucher.supplier) === key(b.voucher.supplier);
    const supplierBPaid = sameSupplier ? 0n : pot / 2n;
    const supplierAPaid = pot - supplierBPaid;

    this.state.slashed = true;
    this.state.paidOut = this.state.bond;
    this.credit(a.voucher.supplier, supplierAPaid);
    if (supplierBPaid > 0n) this.credit(b.voucher.supplier, supplierBPaid);
    this.credit(DEMO_FINDER, finderFee);

    for (const record of this.state.vouchers) {
      if (record.voucher.number === a.voucher.number) record.status = 'conflicted';
    }

    const equivocation: EquivocationRecord = {
      number: a.voucher.number,
      detectedAt: recorded?.detectedAt ?? now(),
      suppliers: [a.voucher.supplier, b.voucher.supplier],
      voucherHashes: [a.digest, b.digest],
      proofA: a,
      proofB: b,
      reported: true,
      finder: DEMO_FINDER,
      supplierAPaid,
      supplierBPaid,
      finderFee,
    };
    this.state.equivocation = equivocation;

    this.pushEvent('TabSlashed', {
      number: equivocation.number,
      amount: remaining,
      supplier: null,
      actor: DEMO_FINDER,
      detail:
        `Vouchers #${equivocation.number} have two signatures over different contents: ` +
        `${formatEth(supplierAPaid)} + ${formatEth(supplierBPaid)} to suppliers, ` +
        `${formatEth(finderFee)} finder fee, trader gets nothing`,
    });
  }

  // ------------------------------------------------------------------
  // Closing
  // ------------------------------------------------------------------

  async requestClose(): Promise<void> {
    this.requireLiveTab();
    if (this.state.closeRequestedAt !== 0) throw ledgerError('CloseAlreadyRequested');
    this.state.closeRequestedAt = now();
    this.pushEvent('CloseRequested', {
      actor: this.trader,
      detail: `Close requested: suppliers have ${DEMO_CLOSE_GRACE_SECONDS}s to redeem`,
    });
  }

  async withdrawRemainder(): Promise<void> {
    this.requireLiveTab();
    if (this.state.closeRequestedAt !== 0) {
      const withdrawableAt = this.state.closeRequestedAt + DEMO_CLOSE_GRACE_SECONDS;
      if (now() < withdrawableAt) {
        throw ledgerError('CloseGraceNotElapsed', `${Math.max(0, withdrawableAt - now())}s left in the window.`);
      }
    } else if (this.state.paidOut !== 0n || this.state.lastNumber !== 0) {
      throw ledgerError('CloseNotRequested');
    }

    const remainder = this.state.bond - this.state.paidOut;
    this.state.settled = true;
    this.credit(this.trader, remainder);
    this.pushEvent('RemainderWithdrawn', {
      actor: this.trader,
      amount: remainder,
      detail: `${formatEth(remainder)} unspent bond returned to the trader`,
    });
  }

  async reset(): Promise<void> {
    this.state = createInitialState();
  }

  // ------------------------------------------------------------------
  // Internals
  // ------------------------------------------------------------------

  private balanceOf(address: Hex): bigint {
    return this.state.balances.get(key(address)) ?? 0n;
  }

  private credit(address: Hex, amount: bigint): void {
    this.state.balances.set(key(address), this.balanceOf(address) + amount);
  }

  private nextTabId(): Hex {
    return keccak256(
      encodeAbiParameters(
        [{ type: 'address' }, { type: 'address' }, { type: 'uint64' }],
        [DEMO_CONTRACT_ADDRESS, this.trader, BigInt(this.state.nonce)],
      ),
    );
  }

  private requireLiveTab(): Hex {
    if (this.state.tabId === null) throw ledgerError('TabNotFound', 'Open a tab first.');
    if (this.state.slashed) throw ledgerError('TabAlreadySlashed');
    if (this.state.settled) throw ledgerError('TabAlreadySettled');
    return this.state.tabId;
  }

  /** The contract's redemption checks, in the same order. */
  private checkVoucher(signed: SignedVoucher, tabId: Hex): void {
    const voucher = signed.voucher;
    if (voucher.tabId !== tabId) throw ledgerError('VoucherTabMismatch');
    if (key(signed.signer) !== key(this.trader)) throw ledgerError('VoucherNotSignedByTrader');
    if (voucher.number <= this.state.lastNumber) {
      throw ledgerError(
        'VoucherSerialNotIncreasing',
        `Serial ${voucher.number} must be higher than ${this.state.lastNumber}.`,
      );
    }
    if (voucher.runningTotal > this.state.bond) {
      throw ledgerError(
        'VoucherRunningTotalExceedsBond',
        `${formatEth(voucher.runningTotal)} is above the ${formatEth(this.state.bond)} bond.`,
      );
    }
    if (this.state.paidOut + voucher.amount > this.state.bond) {
      throw ledgerError('VoucherPayoutExceedsBond');
    }
  }

  private pushEvent(
    type: TabEventType,
    fields: {
      actor?: Hex | null;
      amount?: bigint | null;
      number?: number | null;
      supplier?: Hex | null;
      detail: string;
    },
  ): void {
    this.state.eventSeq += 1;
    this.state.events.push({
      id: `${type}-${this.state.eventSeq}`,
      type,
      at: now(),
      actor: fields.actor ?? null,
      amount: fields.amount ?? null,
      number: fields.number ?? null,
      supplier: fields.supplier ?? null,
      detail: fields.detail,
      txHash: null,
    });
  }
}

function createInitialState(): DemoState {
  const balances = new Map<string, bigint>();
  balances.set(key(DEMO_TRADER), DEMO_TRADER_BALANCE);
  for (const supplier of DEMO_SUPPLIERS) balances.set(key(supplier.address), 0n);
  balances.set(key(DEMO_FINDER), 0n);
  return {
    nonce: 0,
    tabId: null,
    bond: 0n,
    paidOut: 0n,
    lastNumber: 0,
    lastRunningTotal: 0n,
    closeRequestedAt: 0,
    slashed: false,
    settled: false,
    vouchers: [],
    events: [],
    equivocation: null,
    balances,
    eventSeq: 0,
  };
}

function toSigned(record: VoucherRecord): SignedVoucher {
  return {
    voucher: { ...record.voucher },
    signature: record.signature,
    signer: record.signer,
    digest: record.digest,
  };
}

function shortLabel(address: Hex): string {
  const known = DEMO_SUPPLIERS.find((supplier) => key(supplier.address) === key(address));
  if (known) return known.label;
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}
