/**
 * Type declarations for voucher.mjs so the TypeScript web build can import the
 * shared EIP-712 module without a second copy of the encoding rules.
 *
 * Kept self-contained (no viem type imports) so it typechecks wherever the
 * module is consumed.
 */

export type Hex = `0x${string}`;

export interface VoucherInput {
  tabId: Hex;
  number: number | bigint | string;
  amount: number | bigint | string;
  runningTotal: number | bigint | string;
  supplier: Hex;
}

export interface Voucher {
  tabId: Hex;
  number: bigint;
  amount: bigint;
  runningTotal: bigint;
  supplier: Hex;
}

export interface TabProofDomain {
  name: typeof DOMAIN_NAME;
  version: typeof DOMAIN_VERSION;
  chainId: number;
  verifyingContract: Hex;
}

export interface VoucherTypedData {
  domain: TabProofDomain;
  types: typeof voucherTypes;
  primaryType: typeof PRIMARY_TYPE;
  message: Voucher;
}

export interface TypedDataSigner {
  // `any` keeps viem's narrowly typed signers assignable here.
  signTypedData: (args: any) => Promise<Hex>;
  account?: unknown;
}

export const voucherTypes: Readonly<{
  Voucher: readonly { readonly name: 'tabId' | 'number' | 'amount' | 'runningTotal' | 'supplier'; readonly type: string }[];
}>;
export const DOMAIN_NAME: 'TabProof';
export const DOMAIN_VERSION: '1';
export const PRIMARY_TYPE: 'Voucher';

export function domain(chainId: number | bigint | string, verifyingContract: Hex): TabProofDomain;
export function normaliseVoucher(voucher: VoucherInput): Voucher;
export function typedData(voucher: VoucherInput, domainObject: TabProofDomain): VoucherTypedData;
export function hashVoucher(voucher: VoucherInput, domainObject: TabProofDomain): Hex;
export function signVoucher(
  signer: TypedDataSigner,
  voucher: VoucherInput,
  domainObject: TabProofDomain,
): Promise<Hex>;
export function recoverVoucher(voucher: VoucherInput, signature: Hex, domainObject: TabProofDomain): Promise<Hex>;
export function serialiseVoucher(voucher: VoucherInput): string;
export function deserialiseVoucher(json: string | VoucherInput): {
  tabId: Hex;
  number: number;
  amount: bigint;
  runningTotal: bigint;
  supplier: Hex;
};
