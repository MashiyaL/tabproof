/**
 * Deterministic settings for the in-browser demo ledger.
 *
 * Demo mode exists so the app is fully interactive with no wallet, no network
 * and no configuration: real EIP-712 signatures over well-known burner keys,
 * the same bond arithmetic as the contract, and the same serial rules.
 */

import { parseEther } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

import type { Hex } from './types';

/** Simulated deployment: the deterministic first anvil deployment address. */
export const DEMO_CONTRACT_ADDRESS: Hex = '0x5FbDB2315678afecb367f032d93F642f64180aa3';
export const DEMO_CHAIN_ID = 31337;

/** Short enough to demo on stage, long enough to see the window exist. */
export const DEMO_CLOSE_GRACE_SECONDS = 10;
export const DEMO_MIN_BOND = parseEther('0.01');
export const DEMO_OPENING_BOND = parseEther('5');
export const DEMO_TOP_UP_AMOUNT = parseEther('1');
export const DEMO_DEFAULT_VOUCHER_AMOUNT = parseEther('1');
export const DEMO_FINDER_FEE_BPS = 200;
export const DEMO_TRADER_BALANCE = parseEther('100');

/**
 * Anvil's public development keys. They hold nothing real: a burner for the
 * demo, never for funds. The demo trader is anvil account 0.
 */
const BURNER_KEYS = {
  trader: '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80',
  supplierA: '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d',
  supplierB: '0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a',
  supplierC: '0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6',
  finder: '0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a',
} as const;

export const DEMO_TRADER_ACCOUNT = privateKeyToAccount(BURNER_KEYS.trader);
export const DEMO_TRADER = DEMO_TRADER_ACCOUNT.address;
export const DEMO_FINDER = privateKeyToAccount(BURNER_KEYS.finder).address;

export interface DemoSender {
  label: string;
  address: Hex;
}

export const DEMO_SUPPLIERS: readonly DemoSender[] = [
  { label: 'Supplier A', address: privateKeyToAccount(BURNER_KEYS.supplierA).address },
  { label: 'Supplier B', address: privateKeyToAccount(BURNER_KEYS.supplierB).address },
  { label: 'Supplier C', address: privateKeyToAccount(BURNER_KEYS.supplierC).address },
];
