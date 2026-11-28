/**
 * Errors the contract raises, translated into something a person can read.
 *
 * The contract uses custom errors with descriptive names; both ledger modes
 * throw `LedgerError` carrying the contract error name plus a sentence.
 */

export type LedgerErrorCode =
  | 'BondBelowMinimum'
  | 'BondOverflow'
  | 'ZeroAmount'
  | 'ZeroSupplier'
  | 'TabNotFound'
  | 'TabAlreadySlashed'
  | 'TabAlreadySettled'
  | 'TabAlreadyOpen'
  | 'NotTrader'
  | 'VoucherTabMismatch'
  | 'VoucherNotSignedByTrader'
  | 'VoucherSerialNotIncreasing'
  | 'VoucherRunningTotalExceedsBond'
  | 'VoucherPayoutExceedsBond'
  | 'VoucherHighS'
  | 'VoucherBadV'
  | 'VoucherBadLength'
  | 'VoucherZeroSigner'
  | 'EquivocationSameVoucher'
  | 'EquivocationNumberMismatch'
  | 'EquivocationNotAvailable'
  | 'NoVoucher'
  | 'CloseAlreadyRequested'
  | 'CloseGraceNotElapsed'
  | 'CloseNotRequested'
  | 'InsufficientDemoFunds'
  | 'RequestDeclined'
  | 'WalletMissing'
  | 'WrongChain'
  | 'ContractMissing'
  | 'TransactionFailed'
  | 'Unknown';

export class LedgerError extends Error {
  readonly code: LedgerErrorCode;

  constructor(code: LedgerErrorCode, message: string) {
    super(message);
    this.name = 'LedgerError';
    this.code = code;
  }
}

/** How each contract error looks to a trader or a supplier. */
const MESSAGES: Record<LedgerErrorCode, string> = {
  BondBelowMinimum: 'The bond is below the minimum the contract accepts.',
  BondOverflow: 'That bond is larger than the contract can hold.',
  ZeroAmount: 'The amount must be greater than zero.',
  ZeroSupplier: 'A voucher needs a real supplier address.',
  TabNotFound: 'There is no tab with that id.',
  TabAlreadySlashed: 'This tab was slashed; the bond is gone.',
  TabAlreadySettled: 'This tab is already closed and settled.',
  TabAlreadyOpen: 'A tab is already open here. Close or slash it before opening another.',
  NotTrader: 'Only the trader who opened the tab can do that.',
  VoucherTabMismatch: 'That voucher was signed for a different tab.',
  VoucherNotSignedByTrader: 'That signature does not belong to the trader of this tab.',
  VoucherSerialNotIncreasing: 'That serial is not higher than the last one the contract saw.',
  VoucherRunningTotalExceedsBond: 'The running total on that voucher is above the bond.',
  VoucherPayoutExceedsBond: 'The bond does not have enough left to pay that voucher.',
  VoucherHighS: 'That signature is malleable and was rejected.',
  VoucherBadV: 'That signature has an invalid recovery byte.',
  VoucherBadLength: 'That signature is not 65 bytes long.',
  VoucherZeroSigner: 'That signature recovers to the zero address.',
  EquivocationSameVoucher: 'Both vouchers are identical, which is not fraud.',
  EquivocationNumberMismatch: 'Those vouchers carry different serial numbers.',
  EquivocationNotAvailable: 'Sign two different vouchers with the same serial first.',
  NoVoucher: 'Sign a voucher before redeeming it.',
  CloseAlreadyRequested: 'A close request is already pending for this tab.',
  CloseGraceNotElapsed: 'The grace window has not passed yet; suppliers can still redeem.',
  CloseNotRequested: 'Ask to close the tab first, unless it has never been used.',
  InsufficientDemoFunds: 'This demo account does not have enough funds.',
  RequestDeclined: 'The wallet declined the request. Nothing was signed, so nothing was sent.',
  WalletMissing: 'No browser wallet is available to sign this. Return to the front door and enter the demonstration to use the book without one.',
  WrongChain: 'Your wallet is on a different network than this deployment.',
  ContractMissing: 'TabProof is not deployed on this network yet.',
  TransactionFailed: 'The transaction failed.',
  Unknown: 'Something went wrong.',
};

export function ledgerError(code: LedgerErrorCode, detail?: string): LedgerError {
  const base = MESSAGES[code] ?? MESSAGES.Unknown;
  return new LedgerError(code, detail ? `${base} ${detail}` : base);
}

/** Pull the contract error name out of whatever a wallet or viem threw. */
export function errorNameOf(error: unknown): LedgerErrorCode {
  if (error instanceof LedgerError) return error.code;

  let current: unknown = error;
  for (let depth = 0; depth < 8 && current; depth += 1) {
    const candidate = current as { data?: { errorName?: string }; errorName?: string; cause?: unknown };
    const name = candidate.data?.errorName ?? candidate.errorName;
    if (typeof name === 'string' && name in MESSAGES) return name as LedgerErrorCode;
    current = candidate.cause;
  }

  const text = error instanceof Error ? error.message : String(error);
  for (const name of Object.keys(MESSAGES) as LedgerErrorCode[]) {
    if (text.includes(name)) return name;
  }
  if (/user rejected|user denied|denied (the )?(transaction|signature)|rejected the request/i.test(text)) {
    return 'RequestDeclined';
  }
  return 'Unknown';
}

/** Turn anything thrown into a sentence for the UI. */
export function humanError(error: unknown): string {
  if (error instanceof LedgerError) return error.message;
  const code = errorNameOf(error);
  if (code !== 'Unknown') return ledgerError(code).message;
  return error instanceof Error ? error.message : String(error);
}
