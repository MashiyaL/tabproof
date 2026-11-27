#!/usr/bin/env node
/**
 * TabProof end-to-end proof against a local anvil node.
 *
 *   anvil &                                   # or another node on chain 31337
 *   node scripts/e2e.mjs                      # RPC_URL defaults to 127.0.0.1:8545
 *   node scripts/e2e.mjs --transcript /tmp/tabproof-e2e.txt
 *
 * The run deploys a fresh contract, opens a trader tab, redeems vouchers for two
 * suppliers, proves a stale serial is rejected, catches a double-signed voucher
 * with reportEquivocation, then closes an honest tab and returns its remainder.
 * Every balance change is asserted, and the process exits non-zero on failure.
 */

import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { createPublicClient, createWalletClient, formatEther, http, parseEther, parseEventLogs } from 'viem';
import dotenv from 'dotenv';

import { domain, hashVoucher, serialiseVoucher, signVoucher } from '../lib/voucher.mjs';
import { LOCAL_CHAIN_ID, ROOT, anvilAccount, chainFor, explorerLink, loadArtifact, rpcUrlFor } from '../lib/keystore.mjs';

dotenv.config({ path: `${ROOT}/.env`, quiet: true });

const args = process.argv.slice(2);
let transcriptPath = '';
for (let i = 0; i < args.length; i += 1) {
  if (args[i] === '--transcript') transcriptPath = args[i + 1];
  if (args[i] === '--help' || args[i] === '-h') {
    console.log('usage: node scripts/e2e.mjs [--transcript <path>]');
    process.exit(0);
  }
}

const lines = [];
function out(text = '') {
  console.log(text);
  lines.push(text);
}
function flushTranscript() {
  if (!transcriptPath) return;
  try {
    writeFileSync(transcriptPath, `${lines.join('\n')}\n`);
  } catch (error) {
    console.error(`could not write transcript: ${error.message}`);
  }
}

const RPC = process.env.RPC_URL || rpcUrlFor(LOCAL_CHAIN_ID);
const CHAIN_ID = LOCAL_CHAIN_ID;
const MIN_BOND = parseEther('0.01');
const CLOSE_GRACE = 600n;
const FINDER_FEE_BPS = 200n;
const BPS = 10_000n;

const avax = (wei) => `${formatEther(wei)} AVAX`;
const short = (value) => `${value.slice(0, 10)}...${value.slice(-8)}`;

const chain = chainFor(CHAIN_ID);
const transport = http(RPC);
const publicClient = createPublicClient({ chain, transport });

const artifact = loadArtifact();
if (!artifact) {
  console.error('contracts are not built: run `forge build` in contracts/ first');
  process.exit(1);
}

const deployer = anvilAccount(9);
const trader = anvilAccount(0);
const supplierA = anvilAccount(1);
const supplierB = anvilAccount(2);
const supplierC = anvilAccount(3);
const finder = anvilAccount(4);
const relayer = anvilAccount(8);

const walletFor = (account) => createWalletClient({ account, chain, transport });
const wallets = new Map([
  [trader.address, walletFor(trader)],
  [relayer.address, walletFor(relayer)],
  [deployer.address, walletFor(deployer)],
]);

let address;
let abi = artifact.abi;
const read = (functionName, functionArgs = []) =>
  publicClient.readContract({ address, abi, functionName, args: functionArgs });

const balance = (who) => publicClient.getBalance({ address: who });

function decode(logs, eventName) {
  return parseEventLogs({ abi, logs, eventName }).map((entry) => entry.args);
}

async function submit(account, functionName, functionArgs = [], value = 0n) {
  const wallet = wallets.get(account.address) ?? walletFor(account);
  const hash = await wallet.writeContract({
    address,
    abi,
    functionName,
    args: functionArgs,
    value,
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error(`${functionName} transaction ${hash} failed`);
  const gasCost = receipt.gasUsed * receipt.effectiveGasPrice;
  const events = decode(receipt.logs);
  return { hash, receipt, gasCost, events };
}

function revertName(error) {
  let current = error;
  for (let depth = 0; current && depth < 8; depth += 1) {
    if (current?.data?.errorName) return current.data.errorName;
    if (typeof current?.errorName === 'string') return current.errorName;
    current = current.cause;
  }
  const text = String(error?.shortMessage || error?.message || error);
  const match = text.match(/\b([A-Za-z]+)\(/);
  return match ? match[1] : text;
}

async function expectRejection(label, action, expectedError) {
  try {
    await action();
  } catch (error) {
    const name = revertName(error);
    assert.equal(name, expectedError, `${label}: expected ${expectedError}, got ${name}`);
    out(`  rejected as expected: ${label}`);
    out(`    contract said: ${expectedError}`);
    return;
  }
  assert.fail(`${label}: the contract accepted it, but ${expectedError} was expected`);
}

function assertDelta(label, before, after, expected, gasCost = 0n) {
  const delta = after - before + gasCost;
  assert.equal(delta, expected, `${label}: balance moved by ${delta} wei, expected ${expected} wei`);
  out(`  balance check: ${label} -> ${expected >= 0n ? '+' : ''}${avax(expected)}`);
}

async function printActors() {
  const actors = [
    ['deployer', deployer.address],
    ['trader', trader.address],
    ['supplierA', supplierA.address],
    ['supplierB', supplierB.address],
    ['supplierC', supplierC.address],
    ['finder', finder.address],
    ['relayer', relayer.address],
  ];
  out('  actors');
  for (const [name, who] of actors) {
    out(`    ${name.padEnd(10)} ${who}  ${avax(await balance(who))}`);
  }
}

async function printTab(tabId, label = 'tab') {
  const tab = await read('getTab', [tabId]);
  out(`  ${label} ${tabId}`);
  out(
    `    trader ${tab.trader} | bond ${avax(tab.bond)} | paidOut ${avax(tab.paidOut)} | ` +
      `lastNumber ${tab.lastNumber} | lastRunningTotal ${avax(tab.lastRunningTotal)}`,
  );
  out(
    `    closeRequested ${tab.closeRequested} | slashed ${tab.slashed} | settled ${tab.settled} | ` +
      `redeemable ${await read('redemptionAllowed', [tabId])} | remaining ${avax(await read('remainingBond', [tabId]))}`,
  );
  return tab;
}

async function main() {
  out('='.repeat(78));
  out(' TabProof end-to-end proof');
  out('='.repeat(78));
  out(`  chain              ${CHAIN_ID}`);
  out(`  rpc                ${RPC}`);
  out(`  MIN_BOND           ${avax(MIN_BOND)}`);
  out(`  CLOSE_GRACE        ${CLOSE_GRACE}s`);
  out(`  finder fee         ${Number(FINDER_FEE_BPS) / 100}%`);

  const rpcChainId = await publicClient.getChainId();
  assert.equal(rpcChainId, CHAIN_ID, `expected a chain id ${CHAIN_ID} node at ${RPC}, got ${rpcChainId}`);
  await printActors();

  // ------------------------------------------------------------------
  out('');
  out('[1] deploy TabProof');
  const deployerWallet = wallets.get(deployer.address);
  const deployHash = await deployerWallet.deployContract({
    abi,
    bytecode: `0x${artifact.bytecode.replace(/^0x/, '')}`,
    args: [MIN_BOND, CLOSE_GRACE, FINDER_FEE_BPS],
  });
  const deployReceipt = await publicClient.waitForTransactionReceipt({ hash: deployHash });
  assert.equal(deployReceipt.status, 'success', 'deployment failed');
  address = deployReceipt.contractAddress;
  assert.ok(address, 'no contract address in the deploy receipt');
  assert.equal(await read('MIN_BOND'), MIN_BOND, 'MIN_BOND not stored');
  assert.equal(await read('CLOSE_GRACE'), CLOSE_GRACE, 'CLOSE_GRACE not stored');
  out(`  contract           ${address}`);
  out(`  tx                 ${deployHash}`);
  const explorer = explorerLink(CHAIN_ID, address);
  out(`  explorer           ${explorer.url} (${explorer.label})`);

  // ------------------------------------------------------------------
  out('');
  out('[2] the browser/script EIP-712 encoding matches the contract');
  const domainObject = domain(CHAIN_ID, address);
  out(`  domain             ${JSON.stringify(domainObject)}`);
  const sample = {
    tabId: `0x${'11'.repeat(32)}`,
    number: 1,
    amount: parseEther('0.5'),
    runningTotal: parseEther('0.5'),
    supplier: supplierA.address,
  };
  const offchainDigest = hashVoucher(sample, domainObject);
  const onchainDigest = await read('hashVoucher', [sample]);
  out(`  off-chain digest   ${offchainDigest}`);
  out(`  contract digest    ${onchainDigest}`);
  assert.equal(onchainDigest, offchainDigest, 'off-chain and on-chain voucher digests differ');
  out('  match              yes - vouchers signed in the browser are the ones the contract checks');

  // ------------------------------------------------------------------
  out('');
  out('[3] trader opens a bonded tab (track requirement 1)');
  const traderBefore = await balance(trader.address);
  const open = await submit(trader, 'openTab', [], parseEther('5'));
  const tabId = open.events[0].tabId;
  const traderAfter = await balance(trader.address);
  assertDelta('trader locked the 5 AVAX bond (plus gas)', traderBefore, traderAfter, -parseEther('5'), open.gasCost);
  out(`  TabOpened          tabId ${tabId}`);
  out(`  tx                 ${open.hash}`);
  await printTab(tabId, 'tab A (bonded)');

  // ------------------------------------------------------------------
  out('');
  out('[4] voucher #1 pays supplier A (track requirement 2 + 3)');
  const v1 = {
    tabId,
    number: 1,
    amount: parseEther('0.5'),
    runningTotal: parseEther('0.5'),
    supplier: supplierA.address,
  };
  const sig1 = await signVoucher(trader, v1, domainObject);
  out('  voucher (off-chain, free to create):');
  out(serialiseVoucher(v1).split('\n').map((line) => `    ${line}`).join('\n'));
  out(`  signature          ${sig1}`);
  out(`  digest             ${hashVoucher(v1, domainObject)}`);
  const aBefore = await balance(supplierA.address);
  const redeem1 = await submit(relayer, 'redeem', [tabId, v1, sig1]);
  const aAfter = await balance(supplierA.address);
  assertDelta('supplier A received voucher #1', aBefore, aAfter, v1.amount);
  out(`  VoucherRedeemed    number ${redeem1.events[0].number} | supplier ${redeem1.events[0].supplier}`);
  out(`  tx                 ${redeem1.hash} (submitted by a relayer, the supplier needs no gas)`);
  await printTab(tabId, 'tab A');

  // ------------------------------------------------------------------
  out('');
  out('[5] voucher #2 pays a different supplier (running total keeps rising)');
  const v2 = {
    tabId,
    number: 2,
    amount: parseEther('0.75'),
    runningTotal: parseEther('1.25'),
    supplier: supplierB.address,
  };
  const sig2 = await signVoucher(trader, v2, domainObject);
  const bBefore = await balance(supplierB.address);
  const redeem2 = await submit(relayer, 'redeem', [tabId, v2, sig2]);
  const bAfter = await balance(supplierB.address);
  assertDelta('supplier B received voucher #2', bBefore, bAfter, v2.amount);
  out(`  digest             ${hashVoucher(v2, domainObject)}`);
  out(`  tx                 ${redeem2.hash}`);
  await printTab(tabId, 'tab A');

  // ------------------------------------------------------------------
  out('');
  out('[6] a stale voucher cannot be redeemed twice');
  out('  replaying voucher #1 (serial 1, but the contract has seen serial 2):');
  await expectRejection('replay voucher #1', () => submit(relayer, 'redeem', [tabId, v1, sig1]), 'VoucherSerialNotIncreasing');
  assert.equal(await balance(supplierA.address), aAfter, 'a rejected replay must not pay again');

  // ------------------------------------------------------------------
  out('');
  out('[7] the trader signs two different vouchers with the same number 3');
  const cheatA = {
    tabId,
    number: 3,
    amount: parseEther('1'),
    runningTotal: parseEther('2.25'),
    supplier: supplierA.address,
  };
  const cheatC = {
    tabId,
    number: 3,
    amount: parseEther('1'),
    runningTotal: parseEther('2.25'),
    supplier: supplierC.address,
  };
  const cheatSigA = await signVoucher(trader, cheatA, domainObject);
  const cheatSigC = await signVoucher(trader, cheatC, domainObject);
  out(`  voucher 3 -> supplierA  ${hashVoucher(cheatA, domainObject)}`);
  out(`  voucher 3 -> supplierC  ${hashVoucher(cheatC, domainObject)}`);
  out('  same serial, different contents: this is fraud, and the signatures prove it');

  out('');
  out('  supplier A gets to the contract first and is paid 1 AVAX:');
  const a3Before = await balance(supplierA.address);
  await submit(relayer, 'redeem', [tabId, cheatA, cheatSigA]);
  const a3After = await balance(supplierA.address);
  assertDelta('supplier A received the conflicting voucher #3', a3Before, a3After, cheatA.amount);

  out('');
  out("  supplier C's voucher #3 is now stale and cannot be redeemed:");
  await expectRejection(
    'supplier C redeems voucher #3',
    () => submit(relayer, 'redeem', [tabId, cheatC, cheatSigC]),
    'VoucherSerialNotIncreasing',
  );

  out('');
  out('[8] reportEquivocation slashes the bond (track requirement 4)');
  const actualTab = await read('getTab', [tabId]);
  const remaining = actualTab.bond - actualTab.paidOut;
  const expectedFee = (remaining * FINDER_FEE_BPS) / BPS;
  const expectedPot = remaining - expectedFee;
  const expectedShareB = expectedPot / 2n;
  const expectedShareA = expectedPot - expectedShareB;

  const cBefore = await balance(supplierC.address);
  const finderBefore = await balance(finder.address);
  const traderBeforeSlash = await balance(trader.address);
  const slash = await submit(finder, 'reportEquivocation', [
    tabId,
    cheatA,
    cheatSigA,
    cheatC,
    cheatSigC,
  ]);
  const cAfter = await balance(supplierC.address);
  const finderAfter = await balance(finder.address);
  const traderAfterSlash = await balance(trader.address);
  const slashedEvent = slash.events[0];

  assertDelta('supplier C is made whole from the bond', cBefore, cAfter, expectedShareB);
  assertDelta('supplier A also gets a share of the slashed bond', a3After, await balance(supplierA.address), expectedShareA);
  assertDelta('the finder is paid a fee (finder pays only gas)', finderBefore, finderAfter, expectedFee, slash.gasCost);
  assert.equal(traderAfterSlash, traderBeforeSlash, 'the trader must receive nothing');
  out('  balance check: trader received 0 from the bond, as required');

  assert.equal(slashedEvent.number, 3n, 'slash event carries the conflicting serial');
  assert.equal(slashedEvent.finderFee, expectedFee, 'slash event carries the finder fee');
  assert.equal(slashedEvent.totalDistributed, remaining, 'the whole remaining bond is distributed');
  out(
    `  TabSlashed         serial ${slashedEvent.number} | supplierA +${avax(slashedEvent.supplierAPaid)} | ` +
      `supplierC +${avax(slashedEvent.supplierBPaid)} | finder +${avax(slashedEvent.finderFee)}`,
  );
  out(`  tx                 ${slash.hash}`);
  out(
    `  supplier C was promised ${avax(cheatC.amount)} and received ${avax(expectedShareB)} ` +
      `- the honest supplier ends up whole`,
  );
  assert.equal(await read('remainingBond', [tabId]), 0n, 'nothing may remain in a slashed tab');
  out(
    `  the trader's ${avax(actualTab.bond)} bond is gone: ${avax(actualTab.paidOut)} paid out before the slash, ` +
      `${avax(remaining)} distributed by the slash, 0 returned`,
  );
  await printTab(tabId, 'tab A (slashed)');

  out('');
  out('  a slashed tab rejects everything:');
  await expectRejection('redeem a voucher on the slashed tab', () => submit(relayer, 'redeem', [tabId, cheatC, cheatSigC]), 'TabAlreadySlashed');
  await expectRejection('top up a slashed tab', () => submit(trader, 'topUp', [tabId], parseEther('1')), 'TabAlreadySlashed');
  await expectRejection('close a slashed tab', () => submit(trader, 'requestClose', [tabId]), 'TabAlreadySlashed');
  await expectRejection('withdraw from a slashed tab', () => submit(trader, 'withdrawRemainder', [tabId]), 'TabAlreadySlashed');

  // ------------------------------------------------------------------
  out('');
  out('[9] an honest tab: close request, grace window, remainder returned (track requirement 5)');
  const open2 = await submit(trader, 'openTab', [], parseEther('2'));
  const tabId2 = open2.events[0].tabId;
  out(`  TabOpened          tabId ${tabId2} bond ${avax(parseEther('2'))}`);
  await printTab(tabId2, 'tab B (honest)');

  const v4 = {
    tabId: tabId2,
    number: 1,
    amount: parseEther('0.4'),
    runningTotal: parseEther('0.4'),
    supplier: supplierB.address,
  };
  const sig4 = await signVoucher(trader, v4, domainObject);
  const b2Before = await balance(supplierB.address);
  await submit(relayer, 'redeem', [tabId2, v4, sig4]);
  assertDelta('supplier B paid on the honest tab', b2Before, await balance(supplierB.address), v4.amount);

  out('  trader asks to close; the grace window keeps suppliers able to redeem');
  const close = await submit(trader, 'requestClose', [tabId2]);
  const closeEvent = close.events[0];
  out(
    `  CloseRequested     at ${closeEvent.closeRequestedAt} | withdrawable at ${closeEvent.withdrawableAt} ` +
      `(${closeEvent.withdrawableAt - closeEvent.closeRequestedAt}s grace)`,
  );
  const withdrawableAt = await read('withdrawableAt', [tabId2]);
  out(`  withdrawableAt()   ${withdrawableAt}`);

  out('  withdrawing before the grace window has passed:');
  await expectRejection('withdraw during grace', () => submit(trader, 'withdrawRemainder', [tabId2]), 'CloseGraceNotElapsed');

  out('  moving the local chain clock past the grace window...');
  await publicClient.request({ method: 'evm_increaseTime', params: [Number(CLOSE_GRACE) + 1] });
  await publicClient.request({ method: 'evm_mine', params: [] });

  const expectedRefund = parseEther('2') - v4.amount;
  const traderBeforeRefund = await balance(trader.address);
  const withdraw = await submit(trader, 'withdrawRemainder', [tabId2]);
  const traderAfterRefund = await balance(trader.address);
  assertDelta('trader got the unspent bond back (plus gas)', traderBeforeRefund, traderAfterRefund, expectedRefund, withdraw.gasCost);
  const remainderEvent = withdraw.events[0];
  assert.equal(remainderEvent.amount, expectedRefund, 'RemainderWithdrawn amount is wrong');
  out(`  RemainderWithdrawn ${avax(remainderEvent.amount)} returned to the trader`);
  out(`  tx                 ${withdraw.hash}`);
  await printTab(tabId2, 'tab B (settled)');

  out('  a second withdrawal is refused:');
  await expectRejection('withdraw twice', () => submit(trader, 'withdrawRemainder', [tabId2]), 'TabAlreadySettled');

  // ------------------------------------------------------------------
  out('');
  out('[10] final balances');
  await printActors();
  assert.equal(await balance(address), 0n, 'the contract must not strand funds');
  out('  contract balance   0 AVAX (all bonds either paid out or returned)');

  out('');
  out('='.repeat(78));
  out(' PASS: bonded tab, off-chain vouchers, supplier payouts, equivocation');
  out('       slashing and the close/remainder flow all behaved as specified.');
  out('='.repeat(78));
}

main()
  .then(() => {
    flushTranscript();
    process.exitCode = 0;
  })
  .catch((error) => {
    out('');
    out(`FAIL: ${error.message}`);
    if (error.code === 'ECONNREFUSED' || error.message.includes('fetch failed')) {
      out(`hint: is a node running at ${RPC}? start one with: anvil`);
    }
    flushTranscript();
    console.error(error);
    process.exitCode = 1;
  });
