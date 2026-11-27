/**
 * Small, pure helpers for the Crimson bank: house state, counting money,
 * countdown prose and the voucher preview digest.
 */

import { domain, hashVoucher } from '@shared/voucher.mjs';

import { runtimeConfig } from '../../lib/chain';
import {
  DEMO_CHAIN_ID,
  DEMO_CLOSE_GRACE_SECONDS,
  DEMO_CONTRACT_ADDRESS,
  DEMO_FINDER_FEE_BPS,
  DEMO_SUPPLIERS,
} from '../../lib/demoConfig';
import { formatAvax, shortAddress } from '../../lib/format';
import type {
  Hex,
  LedgerSnapshot,
  TabEvent,
  Voucher,
  VoucherRecord,
  VoucherStatus,
} from '../../lib/types';

export type LedgerMode = 'chain' | 'demo';
export type HouseState = 'closed' | 'open' | 'closing' | 'disputed' | 'struck' | 'settled';

export const STATE_LABEL: Record<HouseState, string> = {
  closed: 'Closed',
  open: 'Open',
  closing: 'In its closing window',
  disputed: 'Disputed',
  struck: 'Struck',
  settled: 'Settled',
};

export const NOTE_STATUS: Record<VoucherStatus, string> = {
  signed: 'Unpaid',
  redeemed: 'Paid',
  rejected: 'Refused',
  conflicted: 'Conflicted',
};

/**
 * The day book in the house's own voice. The ledger layer writes engineer's
 * prose ("voucher #1", "locked for this tab"); a clerk does not. Every line
 * is composed here from the event's own fields so both modes read the same.
 */
export function dayBookLine(event: TabEvent | null | undefined): string {
  if (!event) return 'Nothing has been written today.';
  const note = event.number ? serialText(event.number) : 'the note';
  const sum = event.amount !== null ? `${money(event.amount)} AVAX` : 'a sum';
  switch (event.type) {
    case 'TabOpened':
      return `${sum} was sealed as bond and laid in the strongbox.`;
    case 'TabToppedUp':
      return `${sum} was counted in, and the bond was written up.`;
    case 'VoucherRedeemed':
      return `${sum} paid to ${supplierName(event.supplier)} against note ${note}.`;
    case 'VoucherRejected':
      return `Note ${note} was turned away at the counter and torn from the book.`;
    case 'TabSlashed':
      return `Two bodies on ${note}: the bond was struck and divided in public.`;
    case 'CloseRequested':
      return 'The merchant asked to close the book, and the grace candle was lit.';
    case 'RemainderWithdrawn':
      return `${sum} was counted back across the counter to the merchant.`;
    default:
      return event.detail;
  }
}

/** How a note is named on a counter slip: its serial and its sum. */
export function slipLine(record: VoucherRecord): string {
  return `${serialText(record.voucher.number)} · ${money(record.voucher.amount)} AVAX`;
}

/** A serial the way the clerk writes it in the margin. */
export function serialText(serial: number | null | undefined): string {
  if (!serial || serial < 1) return '-';
  return `No. ${String(serial).padStart(3, '0')}`;
}

/** Money always carries four places so the columns line up under one another. */
export function money(wei: bigint): string {
  // Trimmed decimals: whole sums read "5", fractions at most four places. The
  // ledger columns stay true because every figure is set in tabular numerals.
  return formatAvax(wei, 4);
}

/** Exact wei, for the note preview where precision matters. */
export function exactWei(wei: bigint): string {
  return `${wei.toString()} wei`;
}

export function supplierName(address: Hex | null | undefined): string {
  if (!address) return 'an unnamed bearer';
  const known = DEMO_SUPPLIERS.find((supplier) => supplier.address.toLowerCase() === address.toLowerCase());
  return known ? known.label : shortAddress(address, 6, 4);
}

export function finderName(address: Hex | null): string {
  return address ? shortAddress(address, 6, 4) : 'the house witness';
}

export function houseState(snapshot: LedgerSnapshot): HouseState {
  if (!snapshot.tabId) return 'closed';
  if (snapshot.slashed) return 'struck';
  if (snapshot.settled) return 'settled';
  if (snapshot.equivocation) return 'disputed';
  if (snapshot.closeRequestedAt) return 'closing';
  return 'open';
}

/** What is still owed from the bond, with a settled book showing nothing. */
export function outstanding(snapshot: LedgerSnapshot): bigint {
  if (snapshot.settled) return 0n;
  const left = snapshot.bond - snapshot.paidOut;
  return left > 0n ? left : 0n;
}

export function returnedToMerchant(snapshot: LedgerSnapshot): bigint {
  if (!snapshot.settled) return 0n;
  const left = snapshot.bond - snapshot.paidOut;
  return left > 0n ? left : 0n;
}

export function isLive(snapshot: LedgerSnapshot): boolean {
  return Boolean(snapshot.tabId) && !snapshot.slashed && !snapshot.settled;
}

/** The newest note still waiting at the counter. */
export function lastUnpaid(vouchers: VoucherRecord[]): VoucherRecord | null {
  const unpaid = vouchers.filter((record) => record.status === 'signed');
  if (unpaid.length === 0) return null;
  return unpaid.reduce((best, record) => (record.voucher.number >= best.voucher.number ? record : best));
}

/** The newest note the merchant has signed this session, paid or not. */
export function newestSigned(vouchers: VoucherRecord[]): VoucherRecord | null {
  if (vouchers.length === 0) return null;
  return vouchers.reduce((best, record) => (record.voucher.number >= best.voucher.number ? record : best));
}

/** Demo uses the short stage window; the contract's default is ten minutes. */
export function closeGrace(mode: LedgerMode): number {
  return mode === 'demo' ? DEMO_CLOSE_GRACE_SECONDS : 600;
}

export function secondsLeft(
  snapshot: LedgerSnapshot,
  mode: LedgerMode,
  nowSeconds: number,
): number | null {
  if (!snapshot.closeRequestedAt) return null;
  return Math.max(0, snapshot.closeRequestedAt + closeGrace(mode) - nowSeconds);
}

const ONES = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty'];

function numberWords(value: number): string {
  if (value < 20) return ONES[value] ?? String(value);
  if (value < 60) {
    const tens = TENS[Math.floor(value / 10)] ?? '';
    const rest = value % 10;
    return rest ? `${tens}-${ONES[rest]}` : tens;
  }
  return String(value);
}

function plural(value: number, noun: string): string {
  return `${numberWords(value)} ${noun}${value === 1 ? '' : 's'}`;
}

/** "Nine seconds remain", "One minute remain(s)" - the candle's sentence. */
export function countdownPhrase(seconds: number): string {
  const value = Math.max(0, Math.ceil(seconds));
  if (value === 0) return 'The candle is out.';
  if (value < 60) {
    return `${capitalise(plural(value, 'second'))} remain${value === 1 ? 's' : ''}.`;
  }
  const minutes = Math.floor(value / 60);
  const rest = value % 60;
  const head = capitalise(plural(minutes, 'minute'));
  return rest === 0
    ? `${head} remain${minutes === 1 ? 's' : ''}.`
    : `${head} and ${plural(rest, 'second')} remain.`;
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** A plain duration for the counter, e.g. "ten seconds" or "ten minutes". */
export function durationPhrase(seconds: number): string {
  if (seconds < 60) return plural(seconds, 'second');
  const minutes = Math.round(seconds / 60);
  return plural(minutes, 'minute');
}

/** The counter's split in words; kept in one place so copy stays honest. */
export function finderShareBps(): number {
  return DEMO_FINDER_FEE_BPS;
}

/** The EIP-712 domain this page signs under, or null when chain config is absent. */
export function domainFor(mode: LedgerMode) {
  if (mode === 'demo') return domain(DEMO_CHAIN_ID, DEMO_CONTRACT_ADDRESS);
  const config = runtimeConfig();
  if (!config.contractAddress) return null;
  return domain(config.chainId, config.contractAddress);
}

/** The digest the note will carry, shown before the wax is pressed. */
export function previewDigest(mode: LedgerMode, voucher: Voucher): Hex | null {
  const eip712Domain = domainFor(mode);
  if (!eip712Domain) return null;
  return hashVoucher(voucher, eip712Domain);
}

export function shortDigest(digest: Hex | null | undefined): string {
  if (!digest) return 'not held here';
  return shortAddress(digest, 10, 8);
}
