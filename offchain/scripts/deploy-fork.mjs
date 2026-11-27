#!/usr/bin/env node
/**
 * Rehearse the exact Fuji deployment with zero public trace.
 *
 *   node scripts/deploy-fork.mjs        (or: npm run deploy:fork)
 *
 * Starts anvil forked from the Fuji RPC (anvil keeps chain id 43113), funds the
 * deployer on the fork only, runs `deploy.mjs --chain 43113` through the same
 * PRIVATE_KEY path used on the day, prints the address, transaction hash,
 * explorer URL and VITE_CONTRACT_ADDRESS block, and then restores
 * web/src/lib/deployments.json so the committed Fuji slot stays EMPTY.
 *
 * Nothing is broadcast to Avalanche: the fork is a local chain that borrows
 * Fuji's state, and this process stops it on the way out.
 */

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { createPublicClient, http, toHex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import dotenv from 'dotenv';

import {
  DEPLOYMENTS_PATH,
  FUJI_CHAIN_ID,
  ROOT,
  anvilPrivateKey,
  rpcUrlFor,
} from '../lib/keystore.mjs';

dotenv.config({ path: join(ROOT, '.env'), quiet: true });

const PORT = Number(process.env.FORK_PORT ?? 8546);
const FORK_RPC = process.env.FORK_RPC_URL || rpcUrlFor(FUJI_CHAIN_ID);
const RPC = `http://127.0.0.1:${PORT}`;
const KEY = (process.env.PRIVATE_KEY || anvilPrivateKey(0)).trim().replace(/^(?!0x)/, '0x');
const account = privateKeyToAccount(KEY);

const original = existsSync(DEPLOYMENTS_PATH) ? readFileSync(DEPLOYMENTS_PATH, 'utf8') : null;
let anvil = null;

function stopAnvil() {
  if (!anvil) return;
  anvil.kill('SIGTERM');
  anvil = null;
}

function restoreDeployments() {
  if (original !== null) writeFileSync(DEPLOYMENTS_PATH, original);
  const restored = JSON.parse(readFileSync(DEPLOYMENTS_PATH, 'utf8'));
  const fuji = restored['43113'];
  if (fuji && fuji.address) {
    console.error(`ERROR: could not restore deployments.json - chain 43113 still has ${fuji.address}`);
    process.exitCode = 1;
  }
}

async function main() {
  console.log('='.repeat(76));
  console.log(' Fuji deployment rehearsal on a local anvil fork');
  console.log('='.repeat(76));
  console.log(`  fork RPC        ${FORK_RPC}`);
  console.log('  chain id        43113 (anvil keeps the fork chain id)');
  console.log(`  deployer        ${account.address}`);
  console.log('  public trace    none: every transaction stays on this machine');
  console.log('');

  console.log(`[1] starting anvil forked from Fuji on port ${PORT}...`);
  anvil = spawn('anvil', ['--port', String(PORT), '--fork-url', FORK_RPC, '--silent'], {
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  let earlyExit = null;
  anvil.on('exit', (code, signal) => {
    earlyExit = { code, signal };
  });

  const client = createPublicClient({ transport: http(RPC) });
  let chainId = null;
  for (let attempt = 0; attempt < 90; attempt += 1) {
    if (earlyExit) throw new Error(`anvil exited during startup (${JSON.stringify(earlyExit)})`);
    try {
      chainId = await client.getChainId();
      break;
    } catch {
      await sleep(1000);
    }
  }
  if (chainId !== FUJI_CHAIN_ID) {
    throw new Error(`fork reported chain id ${chainId}, expected ${FUJI_CHAIN_ID}`);
  }
  console.log(`    fork is up on chain ${chainId}`);

  console.log('[2] funding the deployer on the fork only...');
  await client.request({
    method: 'anvil_setBalance',
    params: [account.address, toHex(100n * 10n ** 18n)],
  });
  console.log('    100 AVAX of fork-only balance set');

  console.log('[3] running the real deploy command against the fork...');
  console.log('');
  const deploy = spawnSync(
    process.execPath,
    ['scripts/deploy.mjs', '--chain', String(FUJI_CHAIN_ID), '--rpc', RPC],
    {
      cwd: join(ROOT, 'offchain'),
      stdio: 'inherit',
      env: { ...process.env, PRIVATE_KEY: KEY },
    },
  );

  if (deploy.status !== 0) {
    throw new Error(`deploy.mjs exited with status ${deploy.status}`);
  }
  console.log('');
  console.log('    (the explorer link above is printed for shape only: this');
  console.log('     transaction exists on the local fork, not on Fuji)');
}

main()
  .then(() => {
    console.log('');
    console.log('[4] restoring the committed deployment record...');
    restoreDeployments();
    console.log('    web/src/lib/deployments.json chain 43113 is EMPTY again');
    console.log('');
    console.log('='.repeat(76));
    console.log(' REHEARSAL PASSED: the Fuji deploy path works, nothing left the machine.');
    console.log('='.repeat(76));
  })
  .catch((error) => {
    console.log('');
    console.error(`REHEARSAL FAILED: ${error.message}`);
    if (/fetch|connect|ECONN|timed out/i.test(String(error.message))) {
      console.error(`hint: the Fuji RPC ${FORK_RPC} was not reachable from this machine`);
    }
    restoreDeployments();
    process.exitCode = 1;
  })
  .finally(() => {
    stopAnvil();
  });
