/**
 * Runtime configuration: which chain this build targets and which TabProof
 * address belongs to it.
 *
 * The build targets one network, chosen when the page is built:
 *   VITE_CHAIN_ID (or 43113, Avalanche Fuji, the product's network)
 *
 * The contract address comes from:
 *   1. VITE_CONTRACT_ADDRESS (safe to publish; wins over everything)
 *   2. the committed deployment for the target chain in deployments.json
 *   3. nothing - the house is not open on that network, which is a normal
 *      state, not an error
 *
 * A wallet is never asked for permission here. That belongs to lib/wallet.ts.
 */

import { getAddress } from 'viem';

import deployments from './deployments.json';
import type { Hex } from './types';

export interface ChainInfo {
  id: number;
  name: string;
  shortName: string;
  explorerUrl: string | null;
}

export const FUJI_CHAIN_ID = 43113;
export const LOCAL_CHAIN_ID = 31337;

const KNOWN_CHAINS: Record<number, ChainInfo> = {
  1: { id: 1, name: 'Ethereum Mainnet', shortName: 'Ethereum', explorerUrl: 'https://etherscan.io' },
  10: { id: 10, name: 'OP Mainnet', shortName: 'Optimism', explorerUrl: 'https://optimistic.etherscan.io' },
  137: { id: 137, name: 'Polygon', shortName: 'Polygon', explorerUrl: 'https://polygonscan.com' },
  8453: { id: 8453, name: 'Base', shortName: 'Base', explorerUrl: 'https://basescan.org' },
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

/** What a wallet needs to know to add the target chain to itself. */
export interface AddChainParams {
  chainId: Hex;
  chainName: string;
  nativeCurrency: { name: string; symbol: string; decimals: number };
  rpcUrls: string[];
  blockExplorerUrls: string[];
}

/** The public RPC each supported network is read from when none is configured. */
export const DEFAULT_RPC: Record<number, string> = {
  31337: 'http://127.0.0.1:8545',
  43113: 'https://api.avax-test.network/ext/bc/C/rpc',
  43114: 'https://api.avax.network/ext/bc/C/rpc',
};

/** Backup public RPCs, tried in order when the primary read transport fails. */
export const FALLBACK_RPC: Record<number, string[]> = {
  43113: ['https://avalanche-fuji.drpc.org'],
  43114: ['https://avalanche-cchain-rpc.publicnode.com'],
};

export function addChainParams(chainId: number): AddChainParams | null {
  const info = chainInfo(chainId);
  const rpc = DEFAULT_RPC[chainId];
  if (!rpc) return null;
  return {
    chainId: `0x${chainId.toString(16)}` as Hex,
    chainName: info.name,
    nativeCurrency: { name: 'AVAX', symbol: 'AVAX', decimals: 18 },
    rpcUrls: [rpc, ...(FALLBACK_RPC[chainId] ?? [])],
    blockExplorerUrls: info.explorerUrl ? [info.explorerUrl] : [],
  };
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

/** The wallet's chain id as its provider remembers it, without asking. */
export function walletChainId(): number | null {
  if (typeof window === 'undefined' || !window.ethereum) return null;
  return parseChainId(window.ethereum.chainId);
}

/** The chain this build targets. Fuji unless the build says otherwise. */
export function buildChainId(): number {
  return parseChainId(import.meta.env.VITE_CHAIN_ID) ?? FUJI_CHAIN_ID;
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
  const chainId = buildChainId();
  const deployment = deploymentFor(chainId);
  const contractAddress = envAddress ?? deployment?.address ?? null;
  const configuredRpc = import.meta.env.VITE_RPC_URL?.trim() || null;
  const rpcUrl = configuredRpc ?? DEFAULT_RPC[chainId] ?? null;

  return {
    chainId,
    chain: chainInfo(chainId),
    contractAddress,
    rpcUrl,
    source: envAddress ? 'env' : deployment ? 'deployments' : 'none',
    wallet: typeof window !== 'undefined' && Boolean(window.ethereum),
  };
}
