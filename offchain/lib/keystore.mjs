/**
 * Small helpers shared by the off-chain scripts: where things live, reading and
 * writing the deployment record, loading the compiled artifact, and picking the
 * signer for a chain.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { privateKeyToAccount } from 'viem/accounts';
import { avalancheFuji, anvil, hardhat } from 'viem/chains';

/** Repository root, resolved from this file so scripts work from any cwd. */
export const ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
export const CONTRACTS_DIR = join(ROOT, 'contracts');
export const ARTIFACT_PATH = join(CONTRACTS_DIR, 'out', 'TabProof.sol', 'TabProof.json');
export const WEB_LIB_DIR = join(ROOT, 'web', 'src', 'lib');
export const DEPLOYMENTS_PATH = join(WEB_LIB_DIR, 'deployments.json');
export const ABI_PATH = join(WEB_LIB_DIR, 'abi.json');

export const LOCAL_CHAIN_ID = 31337;
export const FUJI_CHAIN_ID = 43113;
export const DEFAULT_LOCAL_RPC = 'http://127.0.0.1:8545';
export const DEFAULT_FUJI_RPC = 'https://api.avax-test.network/ext/bc/C/rpc';

/** Well-known anvil development keys. Never use these anywhere real. */
const ANVIL_KEYS = [
  '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80',
  '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d',
  '0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a',
  '0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6',
  '0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a',
  '0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba',
  '0x92db14e403b83dfe3df233f83dfa3a0d7096f21ca9b0d6d6b8d88b2b4ec1564e',
  '0x4bbbf85ce3377467afe5d46f804f221813b2bb87f24d81f60f1fcdbf7cbf4356',
  '0xdbda1821b80551c9d65939329250298aa3472ba22feea921c0cf5d620ea67b97',
  '0x2a871d0798f97d79848a013d4936a73bf4cc922c825d33c1cf7073dff6d409c6',
];

/**
 * An anvil development private key. Never use these on a real network.
 * @param {number} index 0 is anvil's first default account
 */
export function anvilPrivateKey(index = 0) {
  const key = ANVIL_KEYS[index];
  if (!key) throw new RangeError(`anvilPrivateKey: only ${ANVIL_KEYS.length} default keys are known`);
  return key;
}

/**
 * A viem local account backed by an anvil development key.
 * @param {number} index 0 is anvil's first default account
 */
export function anvilAccount(index = 0) {
  return privateKeyToAccount(anvilPrivateKey(index));
}

/**
 * The chain object for a chain id we support.
 * @param {number} chainId
 */
export function chainFor(chainId) {
  if (chainId === LOCAL_CHAIN_ID) return anvil;
  if (chainId === FUJI_CHAIN_ID) return avalancheFuji;
  if (chainId === 31337) return hardhat;
  throw new RangeError(`chainFor: unsupported chain id ${chainId}`);
}

/**
 * RPC endpoint for a chain, overridable with env vars.
 * @param {number} chainId
 */
export function rpcUrlFor(chainId) {
  if (chainId === LOCAL_CHAIN_ID) return process.env.LOCAL_RPC_URL || process.env.RPC_URL || DEFAULT_LOCAL_RPC;
  if (chainId === FUJI_CHAIN_ID) {
    return (
      process.env.FUJI_RPC_URL ||
      process.env.AVALANCHE_FUJI_RPC_URL ||
      process.env.ORGANIZER_RPC_URL ||
      DEFAULT_FUJI_RPC
    );
  }
  throw new RangeError(`rpcUrlFor: unsupported chain id ${chainId}`);
}

/** Deployment record for every chain we know about. */
export function readDeployments() {
  if (!existsSync(DEPLOYMENTS_PATH)) return {};
  return JSON.parse(readFileSync(DEPLOYMENTS_PATH, 'utf8'));
}

/**
 * The deployment for a chain, or null when it has not been deployed there.
 * @param {number} chainId
 */
export function getDeployment(chainId) {
  const all = readDeployments();
  const entry = all[String(chainId)];
  if (!entry || !entry.address) return null;
  return { ...entry, chainId: Number(chainId) };
}

/**
 * Record a deployment in web/src/lib/deployments.json.
 * @param {number} chainId
 * @param {{ address: string, deployedAt?: number }} deployment
 */
export function writeDeployment(chainId, deployment) {
  const all = readDeployments();
  all[String(chainId)] = {
    address: deployment.address,
    deployedAt: deployment.deployedAt ?? Math.floor(Date.now() / 1000),
  };
  mkdirSync(dirname(DEPLOYMENTS_PATH), { recursive: true });
  writeFileSync(DEPLOYMENTS_PATH, `${JSON.stringify(all, null, 2)}\n`);
  return all[String(chainId)];
}

/**
 * Copy the contract ABI out of the forge artifact so the browser can use it.
 * Returns null when the artifact does not exist yet.
 */
export function writeAbiFromArtifact() {
  const artifact = loadArtifact();
  if (!artifact) return null;
  mkdirSync(WEB_LIB_DIR, { recursive: true });
  writeFileSync(ABI_PATH, `${JSON.stringify(artifact.abi, null, 2)}\n`);
  return artifact.abi;
}

/**
 * Load the compiled TabProof artifact, or null when it has not been built.
 */
export function loadArtifact() {
  if (!existsSync(ARTIFACT_PATH)) return null;
  const artifact = JSON.parse(readFileSync(ARTIFACT_PATH, 'utf8'));
  if (!artifact.abi || !artifact.bytecode?.object) return null;
  return { abi: artifact.abi, bytecode: artifact.bytecode.object };
}

/**
 * Block explorer link for a deployed address.
 * @param {number} chainId
 * @param {string} address
 */
export function explorerLink(chainId, address) {
  if (chainId === FUJI_CHAIN_ID) {
    return { label: 'Snowtrace (Fuji)', url: `https://testnet.snowtrace.io/address/${address}` };
  }
  if (chainId === LOCAL_CHAIN_ID) {
    return { label: 'local anvil, no classic explorer', url: `http://127.0.0.1:8545` };
  }
  return { label: 'unknown explorer', url: '' };
}
