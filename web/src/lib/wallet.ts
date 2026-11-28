/**
 * The wallet door.
 *
 * Everything that talks to an injected wallet lives here: asking for accounts,
 * making sure the wallet sits on the network this build targets, adding that
 * network when the wallet has never heard of it, and remembering which door the
 * visitor came through (a connected wallet, or the demonstration).
 *
 * The rest of the app reads this small store. It never calls the provider
 * itself, so there is exactly one place where a wallet is asked for anything.
 */

import { useSyncExternalStore } from 'react';
import { useEffect } from 'react';
import { getAddress } from 'viem';

import {
  addChainParams,
  chainInfo,
  parseChainId,
  runtimeConfig,
  walletChainId,
  type ChainInfo,
} from './chain';
import type { Hex } from './types';

const ENTRY_KEY = 'tabproof.entry';
const ACCOUNT_KEY = 'tabproof.account';

export type EntryMode = 'demo' | 'live';
export type WalletStatus = 'idle' | 'connecting' | 'connected' | 'wrong-network';

export interface WalletState {
  status: WalletStatus;
  account: Hex | null;
  chainId: number | null;
  /** A plain sentence for the visitor, never a wallet stack trace. */
  error: string | null;
  /** The network this build runs on. */
  target: ChainInfo;
}

export type ConnectResult = 'connected' | 'wrong-network' | 'failed';

const NO_WALLET =
  'No wallet is installed in this browser. Enter the demonstration to use the book without one.';

function readStorage(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string | null): void {
  try {
    if (value === null) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, value);
  } catch {
    // A browser that refuses session storage still gets a working page.
  }
}

export function entryMode(): EntryMode | null {
  const value = readStorage(ENTRY_KEY);
  return value === 'demo' || value === 'live' ? value : null;
}

export function setEntryMode(mode: EntryMode): void {
  writeStorage(ENTRY_KEY, mode);
}

export function clearEntryMode(): void {
  writeStorage(ENTRY_KEY, null);
}

function storedAccount(): Hex | null {
  const value = readStorage(ACCOUNT_KEY);
  return typeof value === 'string' && /^0x[0-9a-fA-F]{40}$/.test(value) ? (getAddress(value) as Hex) : null;
}

function storeAccount(account: Hex | null): void {
  writeStorage(ACCOUNT_KEY, account);
}

/** The network this build targets; the wallet is asked to meet it here. */
export function targetChain(): ChainInfo {
  return chainInfo(runtimeConfig().chainId);
}

function initialState(): WalletState {
  const target = targetChain();
  const account = storedAccount();
  const chainId = walletChainId();
  const onTarget = chainId === null || chainId === target.id;
  return {
    status: account && !onTarget ? 'wrong-network' : account ? 'connected' : 'idle',
    account,
    chainId,
    error: null,
    target,
  };
}

let state: WalletState = initialState();
const listeners = new Set<() => void>();

function setState(patch: Partial<WalletState>): void {
  state = { ...state, ...patch, target: targetChain() };
  for (const listener of [...listeners]) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function snapshot(): WalletState {
  return state;
}

function provider(): EthereumProvider | null {
  return typeof window !== 'undefined' && window.ethereum ? window.ethereum : null;
}

function firstAccount(value: unknown): Hex | null {
  if (!Array.isArray(value)) return null;
  const found = value.find((entry): entry is string => typeof entry === 'string' && /^0x[0-9a-fA-F]{40}$/.test(entry));
  return found ? (getAddress(found) as Hex) : null;
}

function errorCode(error: unknown): number | null {
  if (!error || typeof error !== 'object') return null;
  const code = (error as { code?: unknown }).code;
  return typeof code === 'number' ? code : null;
}

function refused(error: unknown): boolean {
  return errorCode(error) === 4001;
}

function chainName(chainId: number | null): string {
  if (chainId === null) return 'another network';
  return chainInfo(chainId).name;
}

function wrongNetworkSentence(chainId: number | null): string {
  const target = targetChain();
  return `Your wallet is on ${chainName(chainId)}. TabProof runs on ${target.name}. Switch to it to open the book.`;
}

function switchRefusedSentence(): string {
  const target = targetChain();
  return `The network switch was declined in your wallet. TabProof runs on ${target.name}; the book only opens there.`;
}

async function readChainId(eth: EthereumProvider): Promise<number | null> {
  try {
    return parseChainId(await eth.request({ method: 'eth_chainId' }));
  } catch {
    return parseChainId(eth.chainId);
  }
}

function attachEvents(eth: EthereumProvider): void {
  if (attached.has(eth)) return;
  attached.add(eth);
  eth.on?.('accountsChanged', (payload) => {
    const account = firstAccount(payload);
    if (!account) {
      storeAccount(null);
      clearEntryMode();
      setState({ status: 'idle', account: null, error: null });
      return;
    }
    storeAccount(account);
    const chainId = walletChainId();
    setState({
      status: chainId !== null && chainId !== targetChain().id ? 'wrong-network' : 'connected',
      account,
      chainId,
      error: null,
    });
  });
  eth.on?.('chainChanged', (payload) => {
    const chainId = parseChainId(payload) ?? parseChainId(eth.chainId);
    if (!state.account) {
      setState({ chainId });
      return;
    }
    const onTarget = chainId === targetChain().id;
    setState({
      status: onTarget ? 'connected' : 'wrong-network',
      chainId,
      error: onTarget ? null : wrongNetworkSentence(chainId),
    });
  });
}

const attached = new WeakSet<EthereumProvider>();

function connected(account: Hex, chainId: number): void {
  storeAccount(account);
  setState({ status: 'connected', account, chainId, error: null });
}

function failed(sentence: string): void {
  setState({ status: 'idle', account: null, error: sentence });
}

function markWrong(account: Hex, chainId: number | null, declined: boolean): ConnectResult {
  setState({
    status: 'wrong-network',
    account,
    chainId,
    error: declined ? switchRefusedSentence() : wrongNetworkSentence(chainId),
  });
  return 'wrong-network';
}

async function switchToTarget(eth: EthereumProvider, account: Hex): Promise<ConnectResult> {
  const target = targetChain();
  const params = addChainParams(target.id);
  const hexId = `0x${target.id.toString(16)}` as Hex;
  setState({ status: 'connecting', error: null });

  try {
    await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: hexId }] });
  } catch (error) {
    if (errorCode(error) !== 4902 || !params) {
      return markWrong(account, await readChainId(eth), refused(error));
    }
    // The wallet has never heard of this network: offer to add it, then switch.
    try {
      await eth.request({ method: 'wallet_addEthereumChain', params: [params] });
    } catch (addError) {
      return markWrong(account, await readChainId(eth), refused(addError));
    }
    try {
      const now = await readChainId(eth);
      if (now !== target.id) {
        await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: hexId }] });
      }
    } catch (switchError) {
      return markWrong(account, await readChainId(eth), refused(switchError));
    }
  }

  const chainId = await readChainId(eth);
  if (chainId !== target.id) return markWrong(account, chainId, false);
  connected(account, chainId);
  return 'connected';
}

/**
 * Ask the wallet for an account and make sure it is on the build's network.
 * A declined request leaves a plain sentence; a declined network switch leaves
 * the wrong-network state with an offer to try again.
 */
export async function connectWallet(): Promise<ConnectResult> {
  const eth = provider();
  const target = targetChain();

  if (!eth) {
    setState({ status: 'idle', account: null, error: NO_WALLET });
    return 'failed';
  }

  attachEvents(eth);
  setState({ status: 'connecting', error: null });

  let accounts: unknown;
  try {
    accounts = await eth.request({ method: 'eth_requestAccounts' });
  } catch (error) {
    failed(
      refused(error)
        ? 'The connection request was declined in your wallet. Nothing was shared with this page.'
        : 'The wallet could not open a connection. Unlock it and try again.',
    );
    return 'failed';
  }

  const account = firstAccount(accounts);
  if (!account) {
    setState({
      status: 'idle',
      account: null,
      error: 'The wallet returned no account. Unlock it and try again.',
    });
    return 'failed';
  }

  const chainId = await readChainId(eth);
  if (chainId === target.id) {
    connected(account, chainId);
    return 'connected';
  }

  setState({ status: 'wrong-network', account, chainId, error: wrongNetworkSentence(chainId) });
  return switchToTarget(eth, account);
}

/** Try the network switch again, without asking for accounts a second time. */
export async function switchWalletNetwork(): Promise<ConnectResult> {
  const eth = provider();
  if (!eth) {
    setState({ status: 'idle', account: null, error: NO_WALLET });
    return 'failed';
  }
  attachEvents(eth);

  let account = state.account;
  if (!account) {
    try {
      account = firstAccount(await eth.request({ method: 'eth_accounts' }));
    } catch {
      account = null;
    }
  }
  if (!account) return connectWallet();
  return switchToTarget(eth, account);
}

/** Forget the wallet on this page. If the wallet can revoke, it is revoked. */
export async function disconnectWallet(): Promise<void> {
  const eth = provider();
  clearEntryMode();
  storeAccount(null);
  setState({ status: 'idle', account: null, chainId: walletChainId(), error: null });
  if (!eth) return;
  try {
    await eth.request({ method: 'wallet_revokePermissions', params: [{ eth_accounts: {} }] });
  } catch {
    // Not every wallet supports revocation; forgetting it here is enough.
  }
}

/** Leave the book without touching the wallet (the demonstration exit). */
export function leaveBook(): void {
  clearEntryMode();
}

let hydrated: Promise<void> | null = null;

/** Adopt an already-authorised wallet after a reload, silently. */
export function hydrateWallet(): Promise<void> {
  if (hydrated) return hydrated;
  hydrated = (async () => {
    const eth = provider();
    if (!eth) return;
    attachEvents(eth);
    try {
      const accounts = await eth.request({ method: 'eth_accounts' });
      const account = firstAccount(accounts);
      const chainId = await readChainId(eth);
      if (!account) {
        storeAccount(null);
        if (state.account) setState({ status: 'idle', account: null, chainId, error: null });
        return;
      }
      storeAccount(account);
      const onTarget = chainId === targetChain().id;
      setState({
        status: onTarget ? 'connected' : 'wrong-network',
        account,
        chainId,
        error: onTarget ? null : wrongNetworkSentence(chainId),
      });
    } catch {
      // A wallet that cannot answer leaves the page on its initial state.
    }
  })();
  return hydrated;
}

export function useWallet(): WalletState {
  const current = useSyncExternalStore(subscribe, snapshot, snapshot);
  useEffect(() => {
    void hydrateWallet();
  }, []);
  return current;
}

/** Read-only access for the ledger layer. */
export function walletSnapshot(): WalletState {
  return state;
}
