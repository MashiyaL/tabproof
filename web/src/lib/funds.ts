/**
 * How much a bond may be, and what the trader can actually pay for it.
 *
 * The floor is the contract's own: TabProof refuses any bond below `MIN_BOND`,
 * so the counter states that plainly instead of letting a transaction revert.
 * The defaults differ by mode. A live wallet on a faucet holds a few tenths of
 * an AVAX, so a live bond starts small; the demonstration keeps the five AVAX
 * the walk narrates and the hundred the burner trader holds.
 */

import { createPublicClient, http, parseEther } from 'viem';

import { DEFAULT_RPC, runtimeConfig, type RuntimeConfig } from './chain';
import { DEMO_OPENING_BOND, DEMO_TOP_UP_AMOUNT } from './demoConfig';

/** The smallest bond every TabProof deployment accepts, in wei. */
export const MIN_BOND = parseEther('0.01');

/** A live bond small enough for a faucet drip, and the coin added to it. */
export const LIVE_OPENING_BOND = parseEther('0.05');
export const LIVE_TOP_UP = parseEther('0.01');

/**
 * Gas headroom, in gas units, for opening or topping up a tab. The real
 * transaction needs less; the reserve only has to be honest about what the
 * wallet must still hold once the gas is paid.
 */
const GAS_ALLOWANCE = 250_000n;

/** When the chain will not quote a price, assume a reserve a faucet can pay. */
const FALLBACK_GAS_RESERVE = parseEther('0.001');

export type LedgerModeName = 'chain' | 'demo';

/** The sum the plate offers when it opens: live starts small, demo keeps the walk. */
export function defaultBond(mode: LedgerModeName): bigint {
  return mode === 'demo' ? DEMO_OPENING_BOND : LIVE_OPENING_BOND;
}

/** The coin a plate offers to add to a bond that already stands. */
export function defaultTopUp(mode: LedgerModeName): bigint {
  return mode === 'demo' ? DEMO_TOP_UP_AMOUNT : LIVE_TOP_UP;
}

/**
 * What the bond transaction itself will cost, in wei, read from the same RPC
 * the book reads through.
 */
export async function gasReserve(config: RuntimeConfig = runtimeConfig()): Promise<bigint> {
  const rpc = config.rpcUrl ?? DEFAULT_RPC[config.chainId];
  if (!rpc) return FALLBACK_GAS_RESERVE;
  try {
    const client = createPublicClient({ transport: http(rpc) });
    const price = await client.getGasPrice();
    return price * GAS_ALLOWANCE;
  } catch {
    return FALLBACK_GAS_RESERVE;
  }
}
