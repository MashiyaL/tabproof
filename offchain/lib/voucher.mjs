/**
 * TabProof voucher encoding - the single source of truth for EIP-712.
 *
 * This module is plain ESM with no Node-only APIs. The browser build and the
 * Node scripts both import it, so a voucher hashed in the page is the same
 * voucher the contract accepts.
 *
 * Voucher fields must match `contracts/src/TabProof.sol` exactly:
 *   tabId, number (uint64), amount (uint128), runningTotal (uint128), supplier
 */

import { hashTypedData, recoverTypedDataAddress } from 'viem';

/** EIP-712 types for a voucher. Field order must match the Solidity struct. */
export const voucherTypes = Object.freeze({
  Voucher: Object.freeze([
    { name: 'tabId', type: 'bytes32' },
    { name: 'number', type: 'uint64' },
    { name: 'amount', type: 'uint128' },
    { name: 'runningTotal', type: 'uint128' },
    { name: 'supplier', type: 'address' },
  ]),
});

/** Must match the contract's EIP-712 domain. */
export const DOMAIN_NAME = 'TabProof';
export const DOMAIN_VERSION = '1';
export const PRIMARY_TYPE = 'Voucher';

/**
 * Build the EIP-712 domain for a deployment.
 * @param {number|bigint|string} chainId
 * @param {string} verifyingContract
 */
export function domain(chainId, verifyingContract) {
  if (chainId === undefined || chainId === null || chainId === '') {
    throw new TypeError('domain(chainId, verifyingContract): chainId is required');
  }
  if (typeof verifyingContract !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(verifyingContract)) {
    throw new TypeError('domain(chainId, verifyingContract): verifyingContract must be an address');
  }
  return {
    name: DOMAIN_NAME,
    version: DOMAIN_VERSION,
    chainId: Number(chainId),
    verifyingContract,
  };
}

/**
 * Normalise a voucher into the exact types viem signs: bigint amounts, bigint
 * serial, checksummed supplier. Accepts decimal strings from JSON as well.
 * @param {object} voucher
 */
export function normaliseVoucher(voucher) {
  if (voucher === null || typeof voucher !== 'object') throw new TypeError('voucher must be an object');
  const { tabId, supplier } = voucher;
  if (typeof tabId !== 'string' || !/^0x[0-9a-fA-F]{64}$/.test(tabId)) {
    throw new TypeError('voucher.tabId must be a 32-byte hex string');
  }
  if (typeof supplier !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(supplier)) {
    throw new TypeError('voucher.supplier must be an address');
  }
  const number = toInteger(voucher.number, 'voucher.number');
  if (number < 0n || number > 0xffffffffffffffffn) {
    throw new RangeError('voucher.number must fit uint64');
  }
  const amount = toInteger(voucher.amount, 'voucher.amount');
  const runningTotal = toInteger(voucher.runningTotal, 'voucher.runningTotal');
  if (amount < 0n || runningTotal < 0n) throw new RangeError('voucher amounts cannot be negative');
  if (amount > 0xffffffffffffffffffffffffffffffffn || runningTotal > 0xffffffffffffffffffffffffffffffffn) {
    throw new RangeError('voucher amounts must fit uint128');
  }
  return {
    tabId,
    number,
    amount,
    runningTotal,
    supplier,
  };
}

function toInteger(value, label) {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number') {
    if (!Number.isInteger(value)) throw new TypeError(`${label} must be an integer`);
    return BigInt(value);
  }
  if (typeof value === 'string' && /^-?\d+$/.test(value)) return BigInt(value);
  throw new TypeError(`${label} must be an integer, bigint or decimal string`);
}

/**
 * The EIP-712 payload for a voucher.
 * @param {object} voucher
 * @param {object} domainObject result of `domain()`
 */
export function typedData(voucher, domainObject) {
  return {
    domain: domainObject,
    types: voucherTypes,
    primaryType: PRIMARY_TYPE,
    message: normaliseVoucher(voucher),
  };
}

/**
 * EIP-712 digest of a voucher - this is what the contract's `hashVoucher` returns.
 * @param {object} voucher
 * @param {object} domainObject
 * @returns {`0x${string}`}
 */
export function hashVoucher(voucher, domainObject) {
  return hashTypedData(typedData(voucher, domainObject));
}

/**
 * Sign a voucher with a viem local account or wallet client.
 * @param {object} signer viem LocalAccount or WalletClient
 * @param {object} voucher
 * @param {object} domainObject
 * @returns {Promise<`0x${string}`>}
 */
export async function signVoucher(signer, voucher, domainObject) {
  if (!signer || typeof signer.signTypedData !== 'function') {
    throw new TypeError('signVoucher(signer, voucher, domain): signer needs a signTypedData method');
  }
  const payload = typedData(voucher, domainObject);
  if (signer.account) return signer.signTypedData({ account: signer.account, ...payload });
  return signer.signTypedData(payload);
}

/**
 * Recover the signer of a voucher.
 * @param {object} voucher
 * @param {`0x${string}`} signature
 * @param {object} domainObject
 * @returns {Promise<`0x${string}`>}
 */
export async function recoverVoucher(voucher, signature, domainObject) {
  return recoverTypedDataAddress({ ...typedData(voucher, domainObject), signature });
}

/**
 * Render a voucher as a small JSON blob a person can read or copy/paste.
 * Amounts become decimal wei strings so no precision is lost.
 * @param {object} voucher
 * @returns {string}
 */
export function serialiseVoucher(voucher) {
  const v = normaliseVoucher(voucher);
  return JSON.stringify(
    {
      tabId: v.tabId,
      number: v.number.toString(),
      amount: v.amount.toString(),
      runningTotal: v.runningTotal.toString(),
      supplier: v.supplier,
    },
    null,
    2,
  );
}

/**
 * Parse the JSON produced by `serialiseVoucher`. Numbers stay exact; the serial
 * is returned as a number because it is a small counter.
 * @param {string|object} json
 * @returns {{tabId: string, number: number, amount: bigint, runningTotal: bigint, supplier: string}}
 */
export function deserialiseVoucher(json) {
  const raw = typeof json === 'string' ? JSON.parse(json) : json;
  const v = normaliseVoucher(raw);
  return {
    tabId: v.tabId,
    number: Number(v.number),
    amount: v.amount,
    runningTotal: v.runningTotal,
    supplier: v.supplier,
  };
}
