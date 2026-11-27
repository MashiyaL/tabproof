/**
 * The single hook both front ends build against.
 *
 * `useLedger()` returns one snapshot, a mode, the action set, a pending flag and
 * a human error string. The live-chain and in-browser-demo ledgers implement the
 * exact same interface, so an app never needs to care which one is running.
 *
 * Demo mode is selected automatically when there is no wallet, when the
 * configured chain has no deployed address (for example before the Fuji
 * deployment happens), or when the URL says `?mode=demo`. An empty address is a
 * normal demo session, never an error.
 */

import { useEffect, useMemo, useSyncExternalStore } from 'react';

import { detectLedgerMode, requestedModeFromUrl, runtimeConfig, type RequestedMode } from './chain';
import { ChainLedger } from './chainLedger';
import { DEMO_SUPPLIERS, DEMO_TRADER } from './demoConfig';
import { DemoLedger } from './demoLedger';
import { humanError, ledgerError } from './errors';
import {
  emptySnapshot,
  type EquivocationProof,
  type LedgerActions,
  type LedgerBackend,
  type SignVoucherInput,
} from './ledger';
import type { Hex, LedgerSnapshot, SignedVoucher, Voucher } from './types';

export interface UseLedgerOptions {
  /** Defaults to `auto`: live chain when a wallet can sign, otherwise demo. */
  mode?: RequestedMode;
}

export interface UseLedger {
  snapshot: LedgerSnapshot;
  mode: 'chain' | 'demo';
  actions: LedgerActions;
  pending: boolean;
  error: string | null;
}

interface StoreState {
  snapshot: LedgerSnapshot;
  mode: 'chain' | 'demo';
  pending: boolean;
  error: string | null;
}

const initialOverride = requestedModeFromUrl();
let override: RequestedMode = initialOverride;
let backend: LedgerBackend | null = null;
let backendMode: 'chain' | 'demo' | null = null;
let lastSigned: SignedVoucher | null = null;
let bootPromise: Promise<void> | null = null;
let bootedMode: RequestedMode | null = null;

let state: StoreState = {
  snapshot: emptySnapshot(null),
  mode: initialOverride === 'chain' ? 'chain' : 'demo',
  pending: false,
  error: null,
};

const listeners = new Set<() => void>();

function setState(patch: Partial<StoreState>): void {
  state = { ...state, ...patch };
  for (const listener of [...listeners]) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getState(): StoreState {
  return state;
}

function ensureBackend(): LedgerBackend {
  const requested = override;
  const mode: 'chain' | 'demo' = requested === 'auto' ? detectLedgerMode() : requested;
  if (backend && backendMode === mode) return backend;

  backend = mode === 'demo' ? new DemoLedger() : new ChainLedger(runtimeConfig());
  backendMode = mode;
  lastSigned = null;
  setState({ mode, snapshot: emptySnapshot(mode === 'demo' ? DEMO_TRADER : null) });
  return backend;
}

async function refresh(): Promise<void> {
  const active = ensureBackend();
  try {
    const snapshot = await active.snapshot();
    setState({ snapshot });
  } catch (error) {
    setState({ error: humanError(error) });
  }
}

async function boot(mode: RequestedMode): Promise<void> {
  if (bootedMode === mode && bootPromise) return bootPromise;
  bootedMode = mode;
  override = mode;
  bootPromise = (async () => {
    ensureBackend();
    setState({ pending: true });
    await refresh();
    setState({ pending: false });
  })();
  return bootPromise;
}

/** Run an action, keep the UI honest about pending/error, then refresh the view. */
async function run<T>(fn: (active: LedgerBackend) => Promise<T>): Promise<T> {
  setState({ pending: true, error: null });
  try {
    const active = ensureBackend();
    const result = await fn(active);
    await refresh();
    return result;
  } catch (error) {
    setState({ error: humanError(error) });
    throw error;
  } finally {
    setState({ pending: false });
  }
}

function lastSignedFromSnapshot(): SignedVoucher | null {
  const candidates = state.snapshot.vouchers.filter((record) => record.status === 'signed');
  const record = candidates[candidates.length - 1];
  if (!record) return null;
  return {
    voucher: record.voucher,
    signature: record.signature,
    signer: record.signer,
    digest: record.digest,
  };
}

/** Stable across renders so effects that depend on actions do not loop. */
const actions: LedgerActions = {
  openTab(bond?: bigint) {
    return run((active) => active.openTab(bond));
  },
  topUp(amount?: bigint) {
    return run((active) => active.topUp(amount));
  },
  signVoucher(input?: SignVoucherInput) {
    return run(async (active) => {
      const signed = await active.signVoucher(input ?? { supplier: DEMO_SUPPLIERS[0]!.address });
      lastSigned = signed;
      return signed;
    });
  },
  redeem(voucher?: SignedVoucher) {
    const target = voucher ?? lastSigned ?? lastSignedFromSnapshot();
    if (!target) return Promise.reject(ledgerError('NoVoucher'));
    return run((active) => active.redeem(target));
  },
  reportEquivocation(proof?: EquivocationProof) {
    return run((active) => active.reportEquivocation(proof));
  },
  requestClose() {
    return run((active) => active.requestClose());
  },
  withdrawRemainder() {
    return run((active) => active.withdrawRemainder());
  },
  async reset() {
    lastSigned = null;
    await run((active) => active.reset());
  },
};

/**
 * Sign a voucher with the built-in burner key, no wallet involved.
 *
 * This is the demo path the pages use when no wallet exists. It returns the
 * signature, the signer and the digest, so a front end can show all three.
 */
export async function signWithLocalKey(voucher: Voucher): Promise<SignedVoucher> {
  const active = ensureBackend();
  const signed = await active.signWithLocalKey(voucher);
  lastSigned = signed;
  return signed;
}

/** The hook both front ends build against. */
export function useLedger(options: UseLedgerOptions = {}): UseLedger {
  const snapshotState = useSyncExternalStore(subscribe, getState, getState);
  const requested = options.mode ?? 'auto';

  useEffect(() => {
    void boot(requested);
  }, [requested]);

  const stableActions = useMemo(() => actions, []);

  return {
    snapshot: snapshotState.snapshot,
    mode: snapshotState.mode,
    actions: stableActions,
    pending: snapshotState.pending,
    error: snapshotState.error,
  };
}

/** The address shown by the chooser: the configured one, if there is one. */
export function configuredContract(): Hex | null {
  return runtimeConfig().contractAddress;
}
