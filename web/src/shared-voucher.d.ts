/**
 * Ambient types for the shared EIP-712 module in offchain/lib/voucher.mjs.
 * The module itself stays plain JavaScript so Node scripts and the browser
 * import the very same file.
 */
declare module '@shared/voucher.mjs' {
  export type HexString = `0x${string}`;

  export interface VoucherInput {
    tabId: HexString;
    number: number | bigint | string;
    amount: number | bigint | string;
    runningTotal: number | bigint | string;
    supplier: HexString;
  }

  export interface NormalisedVoucher {
    tabId: HexString;
    number: bigint;
    amount: bigint;
    runningTotal: bigint;
    supplier: HexString;
  }

  export interface TabProofDomain {
    name: 'TabProof';
    version: '1';
    chainId: number;
    verifyingContract: HexString;
  }

  export interface TypedDataSigner {
    // `any` keeps viem's narrowly typed signers assignable.
    signTypedData: (args: any) => Promise<HexString>;
    account?: unknown;
  }

  export const voucherTypes: Readonly<{
    Voucher: readonly { readonly name: string; readonly type: string }[];
  }>;
  export const DOMAIN_NAME: 'TabProof';
  export const DOMAIN_VERSION: '1';
  export const PRIMARY_TYPE: 'Voucher';

  export function domain(chainId: number | bigint | string, verifyingContract: HexString): TabProofDomain;
  export function normaliseVoucher(voucher: VoucherInput): NormalisedVoucher;
  export function typedData(
    voucher: VoucherInput,
    domainObject: TabProofDomain,
  ): {
    domain: TabProofDomain;
    types: typeof voucherTypes;
    primaryType: 'Voucher';
    message: NormalisedVoucher;
  };
  export function hashVoucher(voucher: VoucherInput, domainObject: TabProofDomain): HexString;
  export function signVoucher(
    signer: TypedDataSigner,
    voucher: VoucherInput,
    domainObject: TabProofDomain,
  ): Promise<HexString>;
  export function recoverVoucher(
    voucher: VoucherInput,
    signature: HexString,
    domainObject: TabProofDomain,
  ): Promise<HexString>;
  export function serialiseVoucher(voucher: VoucherInput): string;
  export function deserialiseVoucher(json: string | VoucherInput): {
    tabId: HexString;
    number: number;
    amount: bigint;
    runningTotal: bigint;
    supplier: HexString;
  };
}
