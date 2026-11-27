#!/usr/bin/env node
/**
 * Deploy TabProof and record the address where the web app can find it.
 *
 *   node scripts/deploy.mjs --chain 31337          # local anvil, anvil key 0
 *   node scripts/deploy.mjs --chain 43113          # Fuji with PRIVATE_KEY from .env
 *   node scripts/deploy.mjs --chain 43113 --account my-deployer   # Fuji via Foundry keystore
 *
 * The chain id defaults to DEPLOY_CHAIN_ID from .env, then to 31337. Signing uses
 * PRIVATE_KEY when it is set (the primary path, nothing Foundry-specific), the
 * anvil key for local deploys, and the Foundry keystore only when it is asked for.
 *
 * Writes web/src/lib/deployments.json (under the chain id) and web/src/lib/abi.json,
 * then prints the address, the transaction hash, the explorer link and a
 * ready-to-paste VITE_CONTRACT_ADDRESS block.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { createPublicClient, createWalletClient, getAddress, http, parseEther } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import dotenv from 'dotenv';

import {
  CONTRACTS_DIR,
  FUJI_CHAIN_ID,
  LOCAL_CHAIN_ID,
  ROOT,
  anvilAccount,
  chainFor,
  explorerLink,
  loadArtifact,
  rpcUrlFor,
  writeAbiFromArtifact,
  writeDeployment,
} from '../lib/keystore.mjs';

dotenv.config({ path: join(ROOT, '.env'), quiet: true });
dotenv.config({ path: join(ROOT, 'offchain', '.env'), quiet: true });

const DEFAULTS = {
  minBondAvax: '0.01',
  closeGrace: '600',
  finderFeeBps: '200',
};

function parseArgs(argv) {
  const args = {
    chain: String(process.env.DEPLOY_CHAIN_ID ?? LOCAL_CHAIN_ID),
    minBondAvax: process.env.MIN_BOND_AVAX ?? DEFAULTS.minBondAvax,
    closeGrace: process.env.CLOSE_GRACE ?? DEFAULTS.closeGrace,
    finderFeeBps: process.env.FINDER_FEE_BPS ?? DEFAULTS.finderFeeBps,
    account: process.env.DEPLOY_ACCOUNT ?? 'tabproof-deployer',
    passwordFile: process.env.DEPLOY_PASSWORD_FILE ?? join(homedir(), '.foundry', 'tabproof-deployer.pass'),
    privateKey: process.env.DEPLOY_PRIVATE_KEY ?? '',
    rpc: '',
    accountExplicit: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith('--')) throw new Error(`${arg} needs a value`);
      i += 1;
      return value;
    };
    switch (arg) {
      case '--chain':
        args.chain = next();
        break;
      case '--rpc':
      case '--rpc-url':
        args.rpc = next();
        break;
      case '--min-bond':
        args.minBondAvax = next();
        break;
      case '--close-grace':
        args.closeGrace = next();
        break;
      case '--finder-fee-bps':
        args.finderFeeBps = next();
        break;
      case '--account':
        args.account = next();
        args.accountExplicit = true;
        break;
      case '--password-file':
        args.passwordFile = next().replace(/^~(?=$|\/)/, homedir());
        args.accountExplicit = true;
        break;
      case '--private-key':
        args.privateKey = next();
        break;
      case '--help':
      case '-h':
        console.log(
          [
            'Usage: node scripts/deploy.mjs [options]',
            '',
            '  --chain <id>           31337 (default) or 43113',
            '  --rpc <url>            RPC endpoint (defaults per chain)',
            '  --min-bond <avax>      minimum bond in AVAX (default 0.01)',
            '  --close-grace <secs>   close grace window (default 600)',
            '  --finder-fee-bps <n>   equivocation finder fee in bps (default 200)',
            '  --account <name>       Foundry keystore account (default tabproof-deployer)',
            '  --password-file <path> keystore password file',
            '  --private-key <hex>    raw key instead of a keystore (local only)',
            '',
            'Fuji uses `forge create` so the key never leaves the Foundry keystore.',
          ].join('\n'),
        );
        process.exit(0);
        break;
      default:
        throw new Error(`unknown argument ${arg}`);
    }
  }
  return args;
}

function normalizePrivateKey(raw) {
  const trimmed = raw.trim();
  return trimmed.startsWith('0x') ? trimmed : `0x${trimmed}`;
}

function ensureBuild() {
  if (loadArtifact()) return loadArtifact();
  console.log('compiling contracts...');
  execFileSync('forge', ['build'], { cwd: CONTRACTS_DIR, stdio: 'inherit' });
  const artifact = loadArtifact();
  if (!artifact) throw new Error('forge build did not produce out/TabProof.sol/TabProof.json');
  return artifact;
}

async function deployWithViem({ chainId, rpc, artifact, constructorArgs, account }) {
  const chain = chainFor(chainId);
  const transport = http(rpc);
  const publicClient = createPublicClient({ chain, transport });
  const walletClient = createWalletClient({ account, chain, transport });

  const onchainChainId = await publicClient.getChainId();
  if (onchainChainId !== chainId) {
    throw new Error(`node at ${rpc} reports chain id ${onchainChainId}, expected ${chainId}`);
  }

  const balance = await publicClient.getBalance({ address: account.address });
  if (balance === 0n) {
    throw new Error(`deployer ${account.address} has no balance on chain ${chainId}; fund it first`);
  }

  const hash = await walletClient.deployContract({
    abi: artifact.abi,
    bytecode: `0x${artifact.bytecode.replace(/^0x/, '')}`,
    args: constructorArgs,
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success' || !receipt.contractAddress) {
    throw new Error(`deployment transaction ${hash} did not create a contract`);
  }
  const block = await publicClient.getBlock({ blockNumber: receipt.blockNumber });
  return {
    address: getAddress(receipt.contractAddress),
    transactionHash: hash,
    deployer: account.address,
    deployedAt: Number(block.timestamp),
    publicClient,
  };
}

async function deployWithForge({ chainId, rpc, args, constructorArgs }) {
  const chain = chainFor(chainId);
  const publicClient = createPublicClient({ chain, transport: http(rpc) });
  const onchainChainId = await publicClient.getChainId();
  if (onchainChainId !== chainId) {
    throw new Error(`node at ${rpc} reports chain id ${onchainChainId}, expected ${chainId}`);
  }

  if (!existsSync(args.passwordFile)) {
    throw new Error(
      `keystore password file not found: ${args.passwordFile}\n` +
        `Either set PRIVATE_KEY in .env (the simple path) or create the account with:\n` +
        `  cast wallet new --account ${args.account}`,
    );
  }

  const dir = mkdtempSync(join(tmpdir(), 'tabproof-deploy-'));
  const constructorArgsPath = join(dir, 'constructor-args.json');
  writeFileSync(constructorArgsPath, JSON.stringify(constructorArgs.map((value) => value.toString())));

  const forgeArgs = [
    'create',
    'src/TabProof.sol:TabProof',
    '--rpc-url',
    rpc,
    '--account',
    args.account,
    '--password-file',
    args.passwordFile,
    '--broadcast',
    '--json',
    '--constructor-args-path',
    constructorArgsPath,
  ];
  const stdout = execFileSync('forge', forgeArgs, {
    cwd: CONTRACTS_DIR,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  });

  const jsonStart = stdout.indexOf('{');
  if (jsonStart === -1) throw new Error(`could not parse forge create output:\n${stdout}`);
  const result = JSON.parse(stdout.slice(jsonStart));
  if (!result.deployedTo) throw new Error(`forge create did not report a deployed address:\n${stdout}`);

  const receipt = await publicClient.waitForTransactionReceipt({ hash: result.transactionHash });
  const block = await publicClient.getBlock({ blockNumber: receipt.blockNumber });

  return {
    address: getAddress(result.deployedTo),
    transactionHash: result.transactionHash,
    deployer: result.deployer,
    deployedAt: Number(block.timestamp),
    publicClient,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const chainId = Number(args.chain);
  if (!Number.isInteger(chainId)) throw new Error(`--chain must be a chain id, got ${args.chain}`);
  if (chainId !== LOCAL_CHAIN_ID && chainId !== FUJI_CHAIN_ID) {
    throw new Error(`unsupported chain id ${chainId}; TabProof targets 31337 (anvil) and 43113 (Fuji)`);
  }

  const rpc = args.rpc || rpcUrlFor(chainId);
  const minBond = parseEther(args.minBondAvax);
  const closeGrace = Number(args.closeGrace);
  const finderFeeBps = Number(args.finderFeeBps);
  if (!Number.isInteger(closeGrace) || closeGrace <= 0) throw new Error('--close-grace must be positive seconds');
  if (!Number.isInteger(finderFeeBps) || finderFeeBps < 0 || finderFeeBps > 1000) {
    throw new Error('--finder-fee-bps must be between 0 and 1000');
  }

  const artifact = ensureBuild();
  const constructorArgs = [minBond, BigInt(closeGrace), BigInt(finderFeeBps)];

  console.log(`deploying TabProof`);
  console.log(`  chain     ${chainId}`);
  console.log(`  rpc       ${rpc}`);
  console.log(`  MIN_BOND  ${args.minBondAvax} AVAX (${minBond} wei)`);
  console.log(`  GRACE     ${closeGrace}s`);
  console.log(`  FEE       ${finderFeeBps} bps`);

  const rawKey = (args.privateKey || process.env.PRIVATE_KEY || '').trim();
  // A plain PRIVATE_KEY is the primary path and needs no Foundry account.
  // Without one, Fuji falls back to the Foundry keystore (or an explicit --account),
  // and a local deploy uses anvil's first key.
  const useForgeKeystore = !rawKey && (args.accountExplicit || chainId === FUJI_CHAIN_ID);
  const signerLabel = useForgeKeystore
    ? `Foundry keystore account "${args.account}"`
    : rawKey
      ? 'PRIVATE_KEY from the environment'
      : 'anvil default key 0';
  console.log(`  signer    ${signerLabel}`);

  const result = useForgeKeystore
    ? await deployWithForge({ chainId, rpc, args, constructorArgs })
    : await deployWithViem({
        chainId,
        rpc,
        artifact,
        constructorArgs,
        account: rawKey ? privateKeyToAccount(normalizePrivateKey(rawKey)) : anvilAccount(0),
      });

  const code = await result.publicClient.getCode({ address: result.address });
  if (!code || code === '0x') throw new Error(`no contract code at ${result.address}`);
  const onchain = await result.publicClient.readContract({
    address: result.address,
    abi: artifact.abi,
    functionName: 'MIN_BOND',
  });

  const record = writeDeployment(chainId, {
    address: result.address,
    deployedAt: result.deployedAt,
  });
  writeAbiFromArtifact();

  const explorer = explorerLink(chainId, result.address);
  console.log('');
  console.log(`  deployed   ${result.address}`);
  console.log(`  deployer   ${result.deployer}`);
  console.log(`  tx         ${result.transactionHash}`);
  console.log(`  MIN_BOND   ${onchain} wei (read back from the contract)`);
  console.log(`  explorer   ${explorer.url}`);
  console.log(`  recorded   web/src/lib/deployments.json -> ${record.address} (chain ${chainId})`);
  console.log('');
  console.log('  ready to paste into .env at the repository root (optional override):');
  console.log(`    VITE_CHAIN_ID=${chainId}`);
  console.log(`    VITE_CONTRACT_ADDRESS=${result.address}`);
  if (chainId === LOCAL_CHAIN_ID) console.log(`    VITE_RPC_URL=${rpc}`);

  return result;
}

main().catch((error) => {
  console.error('');
  console.error(`deploy failed: ${error.message}`);
  process.exitCode = 1;
});
