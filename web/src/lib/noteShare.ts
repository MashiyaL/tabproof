/**
 * A note of hand that travels.
 *
 * The voucher and its signature are all a supplier needs to be paid, and they
 * are not secret: the promise is a bearer instrument. This file turns a signed
 * voucher into one short line of text that survives a paste into any messenger,
 * and reads that line back into something the contract accepts.
 *
 * The format is deliberately boring and self-checking:
 *
 *   tabproof:v1:<base64url of {"t","n","a","r","s","g"}>
 *
 * t the tab, n the serial, a the sum, r the running total, s the bearer,
 * g the merchant's signature - all as strings, so no number is ever rounded.
 */

import { domain as makeDomain, hashVoucher, recoverVoucher } from '@shared/voucher.mjs';

import type { Hex, Voucher } from './types';

const PREFIX = 'tabproof:v1:';

export interface SharedNote {
  voucher: Voucher;
  signature: Hex;
}

interface Payload {
  t: string;
  n: number;
  a: string;
  r: string;
  s: string;
  g: string;
}

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): string {
  const padded = text.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(padded.padEnd(Math.ceil(padded.length / 4) * 4, '='));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/** One note, as the line of text a merchant sends a supplier. */
export function shareNote(note: { voucher: Voucher; signature: Hex }): string {
  const payload: Payload = {
    t: note.voucher.tabId,
    n: note.voucher.number,
    a: note.voucher.amount.toString(),
    r: note.voucher.runningTotal.toString(),
    s: note.voucher.supplier,
    g: note.signature,
  };
  return `${PREFIX}${toBase64Url(JSON.stringify(payload))}`;
}

const NOT_A_NOTE =
  'That is not a TabProof note. Paste the whole line the merchant sent you, starting with tabproof:v1:';

function isHex(value: unknown, length: number): value is string {
  return typeof value === 'string' && new RegExp(`^0x[0-9a-fA-F]{${length}}$`).test(value);
}

function isDecimal(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9]+$/.test(value);
}

/**
 * Read a pasted note. Throws a sentence a bearer can act on, never a parse
 * error: the person holding the note is not the person who wrote the format.
 */
export function readNote(text: string): SharedNote {
  const trimmed = text.trim().replace(/\s+/g, '');
  if (!trimmed.startsWith(PREFIX)) throw new Error(NOT_A_NOTE);

  let payload: Payload;
  try {
    payload = JSON.parse(fromBase64Url(trimmed.slice(PREFIX.length))) as Payload;
  } catch {
    throw new Error(NOT_A_NOTE);
  }

  if (!payload || typeof payload !== 'object') throw new Error(NOT_A_NOTE);
  if (!isHex(payload.t, 64)) throw new Error(NOT_A_NOTE);
  if (!Number.isSafeInteger(payload.n) || payload.n <= 0) throw new Error(NOT_A_NOTE);
  if (!isDecimal(payload.a) || !isDecimal(payload.r)) throw new Error(NOT_A_NOTE);
  if (!isHex(payload.s, 40)) throw new Error(NOT_A_NOTE);
  if (!isHex(payload.g, 130)) throw new Error(NOT_A_NOTE);

  return {
    voucher: {
      tabId: payload.t as Hex,
      number: payload.n,
      amount: BigInt(payload.a),
      runningTotal: BigInt(payload.r),
      supplier: payload.s as Hex,
    },
    signature: payload.g as Hex,
  };
}

/**
 * Name a note the way the book does: its EIP-712 digest and the address that
 * signed it. The domain is the book's own (the chain and contract it reads),
 * so a note that travelled is identified exactly as the one that was signed.
 */
export async function identifyNote(
  note: SharedNote,
  chainId: number,
  contractAddress: Hex,
): Promise<{ digest: Hex; signer: Hex }> {
  const domainObject = makeDomain(chainId, contractAddress);
  return {
    digest: hashVoucher(note.voucher, domainObject) as Hex,
    signer: (await recoverVoucher(note.voucher, note.signature, domainObject)) as Hex,
  };
}

/** True when a note can be copied at all: without a signature it proves nothing. */
export function canShare(note: { signature: Hex }): boolean {
  return isHex(note.signature, 130);
}

/** Copy text, falling back to a hidden field for browsers without the API. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const field = document.createElement('textarea');
      field.value = text;
      field.setAttribute('readonly', '');
      field.style.position = 'fixed';
      field.style.opacity = '0';
      document.body.appendChild(field);
      field.select();
      const copied = document.execCommand('copy');
      field.remove();
      return copied;
    } catch {
      return false;
    }
  }
}
