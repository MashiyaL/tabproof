/**
 * Runtime configuration: which chain and which TabProof address the app should
 * use, and whether that means "live chain" or "in-browser demo".
 *
 * Precedence, as specified:
 *   1. VITE_CONTRACT_ADDRESS (safe to publish; wins over everything)
 *   2. the committed deployment for the chosen chain in deployments.json
 *   3. demo mode
 *
 * Auto mode only selects the live chain when a wallet is present AND there is an
 * address for its chain. An empty Fuji address is therefore an ordinary demo
 * session, never an error.
 */

import { useEffect, useState } from 'react';
import { getAddress } from 'viem';

import deployments from './deployments.json';
import type { Hex } from './types';

export interface ChainInfo {
  id: number;
  name: string;
  shortName: string;
  explorerUrl: string | null;
}

const KNOWN_CHAINS: Record<number, ChainInfo> = {
  31337: { id: 31337, name: 'Avalanche Local (anvil)', shortName: 'Local', explorerUrl: null },
  43113: { id: 43113, name: 'Avalanche Fuji C-Chain', shortName: 'Fuji', explorerUrl: 'https://testnet.snowtrace.io' },
  43114: { id: 43114, name: 'Avalanche C-Chain', shortName: 'C-Chain', explorerUrl: 'https://snowtrace.io' },
};

export function chainInfo(chainId: number): ChainInfo {
  return (
    KNOWN_CHAINS[chainId] ?? {
      id: chainId,
      name: `Chain ${chainId}`,
      shortName: `Chain ${chainId}`,
      explorerUrl: null,
    }
  );
}

interface DeploymentEntry {
  address: string;
  deployedAt: number;
}

const DEPLOYMENTS = deployments as unknown as Record<string, DeploymentEntry>;

export function isValidAddress(value: string | null | undefined): value is Hex {
  return typeof value === 'string' && /^0x[0-9a-fA-F]{40}$/.test(value);
}

export function deploymentFor(chainId: number): { address: Hex; deployedAt: number } | null {
  const entry = DEPLOYMENTS[String(chainId)];
  if (!entry || !isValidAddress(entry.address) || entry.address === '0x0000000000000000000000000000000000000000') {
    return null;
  }
  return { address: getAddress(entry.address), deployedAt: entry.deployedAt };
}

export function deployedChainIds(): number[] {
  return Object.keys(DEPLOYMENTS)
    .map((key) => Number(key))
    .filter((chainId) => deploymentFor(chainId) !== null);
}

export function parseChainId(value: unknown): number | null {
  if (typeof value === 'number') return Number.isInteger(value) ? value : null;
  if (typeof value !== 'string' || value.trim() === '') return null;
  const trimmed = value.trim();
  const parsed = /^0x[0-9a-f]+$/i.test(trimmed) ? Number.parseInt(trimmed, 16) : Number.parseInt(trimmed, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

/** The wallet's chain id right now, without asking for permission. */
export function walletChainId(): number | null {
  if (typeof window === 'undefined' || !window.ethereum) return null;
  return parseChainId(window.ethereum.chainId);
}

export type RequestedMode = 'auto' | 'chain' | 'demo';

/** `?mode=chain` / `?mode=demo` override, mainly so a venue demo is predictable. */
export function requestedModeFromUrl(): RequestedMode {
  if (typeof window === 'undefined') return 'auto';
  const value = new URLSearchParams(window.location.search).get('mode');
  return value === 'chain' || value === 'demo' ? value : 'auto';
}

export interface RuntimeConfig {
  chainId: number;
  chain: ChainInfo;
  contractAddress: Hex | null;
  rpcUrl: string | null;
  source: 'env' | 'deployments' | 'none';
  wallet: boolean;
}

export function runtimeConfig(): RuntimeConfig {
  const envAddress = isValidAddress(import.meta.env.VITE_CONTRACT_ADDRESS)
    ? (import.meta.env.VITE_CONTRACT_ADDRESS as Hex)
    : null;
  const envChainId = parseChainId(import.meta.env.VITE_CHAIN_ID);
  const envRpcUrl = import.meta.env.VITE_RPC_URL?.trim() || null;
  const wallet = typeof window !== 'undefined' && Boolean(window.ethereum);
  const walletId = walletChainId();

  let chainId: number;
  if (envChainId !== null) {
    chainId = envChainId;
  } else if (walletId !== null && deploymentFor(walletId)) {
    chainId = walletId;
  } else if (envAddress !== null) {
    chainId = 43113;
  } else if (deploymentFor(43113)) {
    chainId = 43113;
  } else if (deploymentFor(31337)) {
    chainId = 31337;
  } else {
    chainId = 31337;
  }

  const deployment = deploymentFor(chainId);
  const contractAddress = envAddress ?? deployment?.address ?? null;

  return {
    chainId,
    chain: chainInfo(chainId),
    contractAddress,
    rpcUrl: envRpcUrl,
    source: envAddress ? 'env' : deployment ? 'deployments' : 'none',
    wallet,
  };
}

/** Auto: live chain only when a wallet can sign and an address exists. */
export function detectLedgerMode(): 'chain' | 'demo' {
  const requested = requestedModeFromUrl();
  if (requested === 'demo') return 'demo';
  if (requested === 'chain') return 'chain';
  const config = runtimeConfig();
  return config.wallet && config.contractAddress ? 'chain' : 'demo';
}

/** Re-render when the wallet switches chains. */
export function useWalletChainId(): number | null {
  const [chainId, setChainId] = useState<number | null>(() => walletChainId());

  useEffect(() => {
    const provider = window.ethereum;
    if (!provider?.on) return;
    const onChange = (...args: never[]) => {
      const next = args[0];
      setChainId(parseChainId(typeof next === 'string' ? next : provider.chainId));
    };
    provider.on('chainChanged', onChange);
    return () => provider.removeListener?.('chainChanged', onChange);
  }, []);

  return chainId;
}
