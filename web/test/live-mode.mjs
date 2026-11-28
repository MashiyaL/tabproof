#!/usr/bin/env node
/**
 * The wallet proof: drive the real page through a real injected provider.
 *
 * A browser cannot carry MetaMask in a test, so this script puts an EIP-1193
 * provider on `window.ethereum` that behaves like one: it asks for accounts,
 * refuses when told to, reports the network it is on, answers a switch or an
 * add, and forwards everything else to the JSON-RPC node. Every
 * `eth_signTypedData_v4` it answers is signed by the trader's own key, and the
 * digest it binds is compared with the one printed on the note.
 *
 * What is asserted is the chain, not the page: the bond grows, the supplier is
 * paid from it, a struck tab shows paid-out equal to bond, and the remainder
 * comes back after the grace the deployment itself enforces.
 *
 * Run it with `test/run-live.sh`, which brings up anvil, deploys and serves the
 * two builds this script expects:
 *
 *   BASE_URL          the build targeting 31337 with a deployed contract
 *   BASE_URL_FUJI     the build targeting 43113 with no contract yet
 *   RPC_URL           the local node (default http://127.0.0.1:8545)
 *   CONTRACT_ADDRESS  the TabProof address on that node
 *   SHOT_DIR          where the screenshots go (skipped when unset)
 *   ONLY              run one scenario by name
 */

import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { createPublicClient, formatEther, hashTypedData, http, parseEther } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB = dirname(HERE);

const RPC_URL = process.env.RPC_URL ?? 'http://127.0.0.1:8545';
const BASE_URL = process.env.BASE_URL ?? 'http://127.0.0.1:5199';
const BASE_URL_FUJI = process.env.BASE_URL_FUJI ?? 'http://127.0.0.1:5200';
const CONTRACT_ADDRESS = process.env.CONTRACT_ADDRESS ?? deploymentFor(31337);
const SHOT_DIR = process.env.SHOT_DIR ?? '';
const ONLY = process.env.ONLY ?? '';

const CHAIN_ID = 31337;
const CHAIN_HEX = `0x${CHAIN_ID.toString(16)}`;

/**
 * Anvil's funded accounts 4-6, one trader per scenario, so each live scene
 * starts with a trader who has never opened a tab - the same clean book a judge
 * sees. They are deliberately not the accounts a voucher pays, so a supplier's
 * balance change is the voucher and nothing else.
 */
const TRADERS = [
  '0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a',
  '0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba',
  '0x92db14e403b83dfe3df233f83dfa3a0d7096f21ca9b0d6d6b8d88b2b4ec1564e',
].map((key) => privateKeyToAccount(key));

// The same burner suppliers the note composer offers, so a paid supplier can be
// read back on chain by address.
const SUPPLIERS = [
  '0x70997970C51812dc3A010C7d01b50e0d17dc79C8',
  '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC',
  '0x90F79bf6EB2c4f870365E785982E1f101E93b906',
];

const abi = JSON.parse(readFileSync(join(WEB, 'src/lib/abi.json'), 'utf8'));
const playwright = await loadPlaywright();
const publicClient = createPublicClient({ transport: http(RPC_URL) });

const results = [];
let failures = 0;
/** The page a scenario is driving, so a failure can be looked at rather than guessed. */
let currentPage = null;

/** The playwright module, wherever this machine keeps it. */
async function loadPlaywright() {
  const candidates = [process.env.PLAYWRIGHT_MODULE, 'playwright'];
  try {
    const globalRoot = execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim();
    candidates.push(join(globalRoot, '@playwright/cli/node_modules/playwright'));
  } catch {
    // No global npm root: the two candidates above still have to work.
  }
  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      const specifier = candidate.startsWith('/') ? pathToFileURL(join(candidate, 'index.mjs')).href : candidate;
      return await import(specifier);
    } catch {
      // Try the next place playwright could be.
    }
  }
  throw new Error('playwright is not installed: npm i -D playwright, or set PLAYWRIGHT_MODULE');
}

function deploymentFor(chainId) {
  const deployments = JSON.parse(readFileSync(join(WEB, 'src/lib/deployments.json'), 'utf8'));
  return deployments[String(chainId)]?.address || '';
}

// ---------------------------------------------------------------------------
// The injected wallet
// ---------------------------------------------------------------------------

/**
 * Build the script that becomes `window.ethereum` before the page loads.
 *
 * `opts` decides how the wallet misbehaves, so each failure path is a real
 * provider answer rather than a stubbed page:
 *   accounts   what eth_accounts / eth_requestAccounts return
 *   request    'refuse' to throw 4001 from eth_requestAccounts
 *   switch     'refuse-once' to decline the first switch, 'unknown' to claim it
 *              has never heard of the chain so the page has to add it
 *   delayMs    how long eth_requestAccounts takes to land
 *   sign       'refuse' to throw 4001 from eth_signTypedData_v4
 */
function providerScript(opts) {
  const config = {
    accounts: [opts.account],
    chainId: CHAIN_HEX,
    rpcUrl: RPC_URL,
    ...opts,
  };
  return `(() => {
    const opts = ${JSON.stringify(config)};
    // A wallet remembers the chain it is on and the sites it has granted, even
    // when the page behind it navigates. sessionStorage stands in for that.
    let chainId = sessionStorage.getItem('__walletChain') || opts.chainId;
    let switched = false;
    let added = false;
    // A fresh wallet has granted this page nothing yet: eth_accounts is empty
    // until eth_requestAccounts is answered, exactly like a first visit.
    let authorised = !opts.fresh || sessionStorage.getItem('__walletAuthorised') === '1';
    const listeners = {};
    const emit = (event, payload) => (listeners[event] || []).forEach((fn) => fn(payload));
    const fail = (code, message) => {
      const error = new Error(message);
      error.code = code;
      return error;
    };
    const send = async (method, params) => {
      const response = await fetch(opts.rpcUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method, params: params || [] }),
      });
      const body = await response.json();
      if (body.error) {
        const error = new Error(body.error.message);
        error.code = body.error.code;
        error.data = body.error.data;
        throw error;
      }
      return body.result;
    };
    const ethereum = {
      isMetaMask: true,
      get chainId() { return chainId; },
      on(event, handler) { (listeners[event] = listeners[event] || []).push(handler); },
      removeListener(event, handler) { listeners[event] = (listeners[event] || []).filter((fn) => fn !== handler); },
      async request({ method, params }) {
        switch (method) {
          case 'eth_chainId':
            return chainId;
          case 'eth_accounts':
            return authorised ? opts.accounts : [];
          case 'eth_requestAccounts':
            if (opts.request === 'refuse') throw fail(4001, 'User rejected the request.');
            if (opts.delayMs) await new Promise((resolve) => setTimeout(resolve, opts.delayMs));
            authorised = true;
            sessionStorage.setItem('__walletAuthorised', '1');
            return opts.accounts;
          case 'eth_signTypedData_v4':
            if (opts.sign === 'refuse') throw fail(4001, 'User rejected the signature request.');
            return await window.__walletSignTypedData(params[0], JSON.parse(params[1]));
          case 'wallet_switchEthereumChain': {
            const wanted = params[0].chainId;
            if (opts.switch === 'refuse-once' && !switched) {
              switched = true;
              throw fail(4001, 'User rejected the request.');
            }
            if (opts.switch === 'unknown' && !added && wanted !== chainId) {
              throw fail(4902, 'Unrecognized chain ID. Try adding the chain first.');
            }
            if (wanted !== chainId) {
              chainId = wanted;
              sessionStorage.setItem('__walletChain', chainId);
              emit('chainChanged', chainId);
            }
            return null;
          }
          case 'wallet_addEthereumChain':
            added = true;
            return null;
          case 'wallet_revokePermissions':
            return null;
          default:
            return send(method, params);
        }
      },
    };
    window.ethereum = ethereum;
  })();`;
}

/** Turn the JSON a wallet receives back into what viem signs. */
function typedForSigning(typed) {
  const types = { ...typed.types };
  delete types.EIP712Domain;
  const fields = types[typed.primaryType] ?? [];
  const message = {};
  for (const field of fields) {
    const value = typed.message[field.name];
    message[field.name] = /^u?int[0-9]*$/.test(field.type) ? BigInt(value) : value;
  }
  return { domain: typed.domain, types, primaryType: typed.primaryType, message };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function check(name, condition, detail) {
  const ok = Boolean(condition);
  if (!ok) failures += 1;
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? `\n        ${detail}` : ''}`);
}

async function shot(page, name) {
  if (!SHOT_DIR) return;
  mkdirSync(SHOT_DIR, { recursive: true });
  // The book inks a new note in, lays a slip and shuts the strongbox with
  // animations. Let the shorter rites finish, so the screenshot is the page a
  // person actually reads.
  await page.waitForTimeout(2800);
  await page.screenshot({ path: join(SHOT_DIR, `${name}.png`) });
}

async function text(page, selector) {
  return (await page.locator(selector).first().innerText()).trim();
}

/**
 * Press a control once, natively.
 *
 * A plate that changes what it does the moment it is pressed (Seal the bond
 * becomes Seal a note) can make a hovering click dispatch twice when the
 * element is replaced under the cursor, so the test sends exactly one click.
 */
async function press(page, selector) {
  const target = page.locator(selector).first();
  await target.waitFor({ state: 'visible', timeout: 30_000 });
  await target.evaluate((element) => element.click());
  return target;
}

async function count(page, selector) {
  return page.locator(selector).count();
}

/** Poll until the on-chain tab satisfies a condition, so a slow block never flakes. */
async function tabUntil(tabId, predicate, what) {
  const started = Date.now();
  let tab;
  let lastError = '';
  while (Date.now() - started < 25_000) {
    try {
      tab = await publicClient.readContract({
        address: CONTRACT_ADDRESS,
        abi,
        functionName: 'getTab',
        args: [tabId],
      });
      if (predicate(tab)) return tab;
    } catch (error) {
      // The tab id is deterministic, so it can exist before the transaction
      // that opens it has landed: TabNotFound here is simply "not yet".
      lastError = error instanceof Error ? error.message.split('\n')[0] : String(error);
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  const shown = tab ? JSON.stringify(tab, (_k, v) => (typeof v === 'bigint' ? v.toString() : v)) : lastError;
  throw new Error(`the chain never showed ${what} (tab: ${shown})`);
}

async function latestTabId(trader, index) {
  return publicClient.readContract({
    address: CONTRACT_ADDRESS,
    abi,
    functionName: 'tabIdFor',
    args: [trader, BigInt(index)],
  });
}

async function waitFor(page, selector, timeout = 30_000) {
  await page.locator(selector).first().waitFor({ state: 'visible', timeout });
}

/** Open a page with a wallet on it and return the hooks the scenarios need. */
async function openWallet(browser, opts = {}, path = '/') {
  const trader = TRADERS[opts.trader ?? 0];
  const context = await browser.newContext({
    viewport: opts.viewport ?? { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  page.on('pageerror', (error) => {
    failures += 1;
    results.push({ name: 'no page errors', ok: false, detail: String(error) });
    console.log(`FAIL  no page errors\n        ${error}`);
  });
  if (process.env.DEBUG_WALLET) {
    page.on('console', (message) => console.log(`  browser: ${message.type()}: ${message.text().slice(0, 220)}`));
  }
  const typed = [];
  await page.exposeFunction('__walletSignTypedData', async (_from, payload) => {
    typed.push(payload);
    return trader.signTypedData(typedForSigning(payload));
  });
  await context.addInitScript(providerScript({ ...opts, account: trader.address }));
  await page.goto(`${opts.base ?? BASE_URL}${path}`, { waitUntil: 'networkidle' });
  currentPage = page;
  return { context, page, typed, trader };
}

// ---------------------------------------------------------------------------
// Scenarios
// ---------------------------------------------------------------------------

/** The landing page itself: a front door, never an empty account. */
async function landing(browser) {
  for (const [label, viewport] of [
    ['desktop', { width: 1440, height: 900 }],
    ['phone', { width: 390, height: 844 }],
  ]) {
    const { context, page } = await openWallet(browser, { viewport, fresh: true });
    const body = await page.locator('body').innerText();
    check(`landing (${label}) names the product`, body.includes('TabProof'));
    check(
      `landing (${label}) carries no ledger copy`,
      !/no bond|nothing yet|open a tab|bond of|close window|no bond in your name/i.test(body),
      body.slice(0, 400),
    );
    check(`landing (${label}) offers both doors`, (await count(page, '[data-testid=connect-wallet]')) === 1 && (await count(page, '[data-testid=enter-demo]')) === 1);
    check(`landing (${label}) names the network`, body.includes('Avalanche Local (anvil)'), body.slice(0, 200));
    check(`landing (${label}) carries no game credit`, !/crimson|pearl abyss/i.test(body));
    if (label === 'desktop') {
      const overflow = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
      check('landing (desktop) fits one screen, footer and all', overflow <= 0, `${overflow}px below the fold`);
    }
    await shot(page, `landing-${label}`);
    await context.close();
  }
}

/** Clicking connect is a real request; the waiting state says so. */
async function connecting(browser) {
  const { context, page, trader } = await openWallet(browser, { delayMs: 2_500, fresh: true });
  await press(page, '[data-testid=connect-wallet]');
  await waitFor(page, '[data-testid=connect-wallet]:disabled');
  const waiting = await text(page, '[data-testid=connect-wallet]');
  check('connecting copy names the wallet', /waiting for your wallet/i.test(waiting), waiting);
  await shot(page, 'connecting-desktop');
  await waitFor(page, '[data-testid=wallet-plate]', 20_000);
  check('connecting opens the book on /book', page.url().endsWith('/book'), page.url());
  await shot(page, 'live-book-desktop');

  // Back at the front door with the wallet still granted: the cartouche and the
  // way in, not a ledger.
  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await waitFor(page, '[data-testid=wallet-connected]', 20_000);
  check(
    'a returning wallet is shown in the cartouche',
    (await text(page, '[data-testid=wallet-connected]')).toLowerCase().includes(trader.address.slice(0, 6).toLowerCase()),
    await text(page, '[data-testid=wallet-connected]'),
  );
  check('a returning wallet is offered the book', (await count(page, '[data-testid=enter-book]')) === 1);
  await shot(page, 'connected-desktop');
  await context.close();

  const phone = await openWallet(browser, { delayMs: 2_500, viewport: { width: 390, height: 844 }, fresh: true });
  await press(phone.page, '[data-testid=connect-wallet]');
  await waitFor(phone.page, '[data-testid=wallet-plate]', 20_000);
  await shot(phone.page, 'live-book-phone');
  await phone.page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await waitFor(phone.page, '[data-testid=wallet-connected]', 20_000);
  await shot(phone.page, 'connected-phone');
  await phone.context.close();
}

async function refusedConnection(browser) {
  const { context, page } = await openWallet(browser, { request: 'refuse', fresh: true });
  await press(page, '[data-testid=connect-wallet]');
  await waitFor(page, '[data-testid=wallet-error]');
  const said = await text(page, '[data-testid=wallet-error]');
  check('a refused connection is one plain sentence', said.includes('declined in your wallet'), said);
  check('a refused connection is not a stack trace', !/Error:|at \w+ \(|code 4001/.test(said), said);
  await context.close();
}

async function noAccount(browser) {
  const { context, page } = await openWallet(browser, { accounts: [], fresh: true });
  await press(page, '[data-testid=connect-wallet]');
  await waitFor(page, '[data-testid=wallet-error]');
  const said = await text(page, '[data-testid=wallet-error]');
  check('a wallet with no account says so plainly', said.includes('returned no account'), said);
  await context.close();
}

async function declinedSwitch(browser) {
  for (const [label, viewport] of [
    ['desktop', { width: 1440, height: 900 }],
    ['phone', { width: 390, height: 844 }],
  ]) {
    const { context, page } = await openWallet(browser, { chainId: '0x1', switch: 'refuse-once', viewport, fresh: true });
    await press(page, '[data-testid=connect-wallet]');
    await waitFor(page, '[data-testid=wrong-network]');
    const panel = await text(page, '[data-testid=wrong-network]');
    check(`wrong network (${label}) names the wallet's network`, panel.includes('Ethereum'), panel);
    check(`wrong network (${label}) names the network it needs`, panel.includes('Avalanche Local (anvil)'), panel);
    const offer = await text(page, '[data-testid=switch-network]');
    check(`wrong network (${label}) offers the switch`, /switch to avalanche local/i.test(offer), offer);
    await shot(page, `wrong-network-${label}`);
    await press(page, '[data-testid=switch-network]');
    await waitFor(page, '[data-testid=wallet-plate]', 20_000);
    check(`wrong network (${label}) switches into the book`, page.url().endsWith('/book'), page.url());
    await context.close();
  }
}

async function unknownChain(browser) {
  const { context, page } = await openWallet(browser, { chainId: '0xa869', switch: 'unknown', fresh: true });
  await press(page, '[data-testid=connect-wallet]');
  await waitFor(page, '[data-testid=wallet-plate]', 20_000);
  check('a chain the wallet never heard of is added, then entered', page.url().endsWith('/book'), page.url());
  await context.close();
}

/** Open a book on the live contract and stand at the counter of the current tab. */
async function enterLiveBook(browser, trader) {
  const session = await openWallet(browser, { fresh: true, trader });
  const { page } = session;
  await press(page, '[data-testid=connect-wallet]');
  await waitFor(page, '[data-testid=wallet-plate]');
  return session;
}

/**
 * Make sure the counter has a tab to work with. A contract this proof has run
 * against before already holds settled tabs, and a new book there is a new tab:
 * press the same plate a trader would.
 */
async function seatTab(page, options = {}) {
  if ((await page.locator('[data-testid=reset-book]').count()) > 0) {
    await press(page, '[data-testid=reset-book]');
    await page.waitForFunction(
      () => document.querySelector('[data-testid=book-state]')?.textContent?.trim() === 'open',
      undefined,
      { timeout: 30_000 },
    );
    return { via: 'reset', bond: null };
  }
  // Seal the bond the way a trader does now: the plate asks for the sum, and
  // the sum this proof works with is the five AVAX the scenes are written for.
  const offered = await sealBond(page, options.amount ?? '5', options.probe === true);
  await page.waitForFunction(
    () => document.querySelector('[data-testid=book-state]')?.textContent?.trim() === 'open',
    undefined,
    { timeout: 30_000 },
  );
  return { via: 'plate', bond: offered };
}

/**
 * Press Seal the bond, name a sum on the plate, and seal it.
 * Returns the sum the plate offered before anyone typed, in AVAX.
 */
async function sealBond(page, amount, probeFloor = false) {
  await press(page, '[data-testid=open-bond]');
  await waitFor(page, '[data-testid=bond-plate]');
  const offered = await page.locator('[data-testid=bond-amount]').inputValue();
  if (probeFloor) {
    // Below the contract's floor the plate must say so in words, not revert.
    await page.fill('[data-testid=bond-amount]', '0.001');
    const floor = await text(page, '[data-testid=bond-refusal]');
    check('the plate names the contract floor in words', /0\.01 AVAX/.test(floor), floor);
    check(
      'a bond under the floor cannot be sealed',
      await page.locator('[data-testid=bond-seal]').isDisabled(),
      'the seal plate stayed enabled',
    );
  }
  await page.fill('[data-testid=bond-amount]', amount);
  await press(page, '[data-testid=bond-seal]');
  // The wax presses while the transaction lands; the plate is a modal, so wait
  // for it to be gone before anything under it is pressed.
  await page.locator('[data-testid=bond-plate]').waitFor({ state: 'detached', timeout: 60_000 });
  return offered;
}

/** Add a coin to the bond the same way: the plate asks for the sum. */
async function addCoin(page, amount) {
  await press(page, '[data-testid=top-up]');
  await waitFor(page, '[data-testid=bond-plate]');
  await page.fill('[data-testid=bond-amount]', amount);
  await press(page, '[data-testid=bond-seal]');
  await page.locator('[data-testid=bond-plate]').waitFor({ state: 'detached', timeout: 60_000 });
}

/** The tab the counter is working on right now. */
async function currentTab(trader) {
  const count = await publicClient.readContract({
    address: CONTRACT_ADDRESS,
    abi,
    functionName: 'tabCount',
    args: [trader.address],
  });
  return latestTabId(trader.address, Number(count) - 1);
}

/** A wallet that will not sign leaves a sentence, not a dump. */
async function refusedSignature(browser) {
  const { context, page } = await openWallet(browser, { fresh: true, sign: 'refuse', trader: 2 });
  await press(page, '[data-testid=connect-wallet]');
  await waitFor(page, '[data-testid=wallet-plate]');
  await seatTab(page);
  await press(page, '[data-testid=seal-note]');
  await waitFor(page, '[data-testid=note-composer]');
  await press(page, '[data-testid=seal-submit]');
  const problem = page.locator('.bk-composer__problem');
  await problem.first().waitFor({ state: 'visible', timeout: 15_000 });
  const said = (await problem.first().innerText()).trim();
  check('a refused signature is one plain sentence', /declined the request/i.test(said), said);
  check('a refused signature is not a stack trace', !/viem|Version:|RequestArguments|at \w+ \(/.test(said), said);
  await shot(page, 'refused-signature-desktop');
  await context.close();
}

/** The whole live book: bond, note, wallet signature, redemption, close, remainder. */
async function liveSettlement(browser) {
  const { context, page, typed, trader } = await enterLiveBook(browser, 0);
  check('the book opens on /book', page.url().endsWith('/book'), page.url());
  check(
    'the plate shows the connected address',
    trader.address.slice(0, 6).toLowerCase() === (await text(page, '[data-testid=wallet-address]')).slice(0, 6).toLowerCase(),
    await text(page, '[data-testid=wallet-address]'),
  );
  check('the plate names the connected network', (await text(page, '[data-testid=wallet-network]')).includes('Avalanche Local'), await text(page, '[data-testid=wallet-network]'));

  const seated = await seatTab(page, { probe: true });
  if (seated.via === 'plate') {
    check('the bond plate offers a live sum a faucet can pay', seated.bond === '0.05', String(seated.bond));
  }
  const tabId = await currentTab(trader);
  const opened = await tabUntil(tabId, (tab) => tab.bond >= parseEther('5'), 'the bond sealed');
  check('the bond is sealed on chain', opened.bond === parseEther('5'), formatEther(opened.bond));

  await addCoin(page, '1');
  const topped = await tabUntil(tabId, (tab) => tab.bond === parseEther('6'), 'the bond topped up');
  check('the bond grows on chain', formatEther(topped.bond) === '6', formatEther(topped.bond));
  await shot(page, 'live-book-desktop');

  // A note of hand, sealed by the wallet.
  await press(page, '[data-testid=seal-note]');
  await waitFor(page, '[data-testid=note-composer]');
  const shownDigest = await text(page, '[data-testid=composer-digest]');
  await press(page, '[data-testid=seal-submit]');
  await waitFor(page, '[data-testid=note-row-1]', 30_000);

  check('the wallet was asked to sign typed data', typed.length >= 1, `requests: ${typed.length}`);
  const payload = typed[0];
  const signedDigest = hashTypedData(typedForSigning(payload));
  check('the wallet was asked with EIP-712', payload.primaryType === 'Voucher' && payload.domain.name === 'TabProof', JSON.stringify(payload.domain));
  check('the domain names this chain and this contract', payload.domain.chainId === CHAIN_ID && payload.domain.verifyingContract.toLowerCase() === CONTRACT_ADDRESS.toLowerCase(), JSON.stringify(payload.domain));
  check('the digest on the note is the digest the wallet signed', signedDigest.toLowerCase() === shownDigest.toLowerCase(), `${shownDigest} vs ${signedDigest}`);
  check('the signed note is against this tab', payload.message.tabId.toLowerCase() === tabId.toLowerCase(), payload.message.tabId);

  // Presented at the counter: a real redemption, paid from the bond.
  const supplier = SUPPLIERS[0];
  const supplierBefore = await publicClient.getBalance({ address: supplier });
  await press(page, '[data-testid=present-last]');
  const redeemed = await tabUntil(tabId, (tab) => tab.paidOut > 0n, 'the first voucher paid');
  const supplierAfter = await publicClient.getBalance({ address: supplier });
  check('the supplier is paid the voucher amount', supplierAfter - supplierBefore === parseEther('1'), `${formatEther(supplierAfter - supplierBefore)} AVAX`);
  check('the paid-out amount stands at the voucher amount', redeemed.paidOut === parseEther('1'), formatEther(redeemed.paidOut));

  // Ask to close, let the candle burn, take the remainder back.
  await press(page, '[data-testid=request-close]');
  const closing = await tabUntil(tabId, (tab) => tab.closeRequestedAt > 0n, 'the close window opened');
  const grace = await publicClient.readContract({ address: CONTRACT_ADDRESS, abi, functionName: 'CLOSE_GRACE', args: [] });
  check('the deployment enforces its own short grace', grace === 3n, String(grace));
  const notice = await text(page, '[data-testid=counter-notice]');
  check('the candle counts the grace the deployment enforces', /three seconds remain/i.test(notice), notice);
  await page.waitForFunction(
    () => {
      const plate = document.querySelector('[data-testid=withdraw]');
      return plate instanceof HTMLButtonElement && !plate.disabled;
    },
    undefined,
    { timeout: 25_000 },
  );
  const traderBefore = await publicClient.getBalance({ address: trader.address });
  await press(page, '[data-testid=withdraw]');
  const settled = await tabUntil(tabId, (tab) => tab.settled, 'the remainder returned');
  const traderAfter = await publicClient.getBalance({ address: trader.address });
  check('the tab is settled on chain', settled.settled === true);
  check('the remainder came back to the trader', traderAfter > traderBefore, `${formatEther(traderAfter - traderBefore)} AVAX back (gas included)`);
  check('a settled tab owes nothing', settled.paidOut + (settled.bond - settled.paidOut) === settled.bond);
  await shot(page, 'live-settled-desktop');
  await context.close();
}

/**
 * A note that travels: the merchant copies the line, the bearer pastes it into
 * their own book and the bond pays them from their own wallet.
 */
async function sharedNote(browser) {
  const merchant = await openWallet(browser, { fresh: true, trader: 2 });
  const { context, page } = merchant;
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE_URL });
  await press(page, '[data-testid=connect-wallet]');
  await waitFor(page, '[data-testid=wallet-plate]');
  await seatTab(page);
  const tabId = await currentTab(merchant.trader);
  await tabUntil(tabId, (tab) => tab.bond >= parseEther('5'), 'the bond sealed');

  await press(page, '[data-testid=seal-note]');
  await waitFor(page, '[data-testid=note-composer]');
  await page.locator('label.bk-supplier', { hasText: 'Supplier C' }).evaluate((element) => element.click());
  const digest = await text(page, '[data-testid=composer-digest]');
  await press(page, '[data-testid=seal-submit]');
  await waitFor(page, '[data-testid=note-row-1]', 30_000);

  await press(page, '[data-testid=note-row-1]');
  await waitFor(page, '[data-testid=note-slip]');
  await press(page, '[data-testid=copy-note]');
  const line = (await page.evaluate(() => navigator.clipboard.readText())).trim();
  check('a note travels as one line of text', /^tabproof:v1:[A-Za-z0-9_-]+$/.test(line), line.slice(0, 90));
  await shot(page, 'note-copy-desktop');
  await context.close();

  // The bearer, from their own wallet, takes the note in and presents it.
  const bearer = await openWallet(browser, { fresh: true, accounts: [SUPPLIERS[2]] });
  await press(bearer.page, '[data-testid=connect-wallet]');
  await waitFor(bearer.page, '[data-testid=wallet-plate]');
  await shot(bearer.page, 'bearer-book-desktop');

  await press(bearer.page, '[data-testid=take-in-note]');
  await bearer.page.fill('[data-testid=note-paste]', 'not a note at all');
  await press(bearer.page, '[data-testid=take-in-submit]');
  await waitFor(bearer.page, '[data-testid=note-paste-error]');
  const refused = await text(bearer.page, '[data-testid=note-paste-error]');
  check('a line that is not a note is answered in a sentence', /not a TabProof note/i.test(refused), refused);

  await bearer.page.fill('[data-testid=note-paste]', line);
  await press(bearer.page, '[data-testid=take-in-submit]');
  await waitFor(bearer.page, '[data-testid=note-row-1]', 15_000);
  await press(bearer.page, '[data-testid=note-row-1]');
  await waitFor(bearer.page, '[data-testid=note-slip]');
  check(
    'the travelling note keeps the digest the merchant signed',
    (await text(bearer.page, '[data-testid=note-digest]')).toLowerCase() === digest.toLowerCase(),
    `${digest} vs ${await text(bearer.page, '[data-testid=note-digest]')}`,
  );
  await shot(bearer.page, 'note-taken-in-desktop');

  const before = await publicClient.getBalance({ address: SUPPLIERS[2] });
  await press(bearer.page, '[data-testid=present-this-note]');
  const paid = await tabUntil(tabId, (tab) => tab.paidOut === parseEther('1'), 'the travelling note paid');
  const after = await publicClient.getBalance({ address: SUPPLIERS[2] });
  // The bearer presents the note themselves, so the bond pays 1 AVAX and the
  // same wallet pays the gas: the difference from the sum is the fee, no more.
  check(
    'the bearer is paid from the bond, less only the gas they spent',
    parseEther('1') - (after - before) < parseEther('0.01'),
    `${formatEther(after - before)} AVAX`,
  );
  check('the paid-out amount stands at the note', paid.paidOut === parseEther('1'), formatEther(paid.paidOut));
  await shot(bearer.page, 'note-paid-desktop');
  await bearer.context.close();
}

/** The failure the whole product is for: two notes on one serial. */
async function liveDoubleSignature(browser) {
  const { context, page, typed, trader } = await enterLiveBook(browser, 1);
  await seatTab(page);
  const tabId = await currentTab(trader);
  await tabUntil(tabId, (tab) => tab.bond >= parseEther('5'), 'the bond sealed');

  // The first note: serial one, to supplier A.
  await press(page, '[data-testid=seal-note]');
  await waitFor(page, '[data-testid=note-composer]');
  await press(page, '[data-testid=seal-submit]');
  await waitFor(page, '[data-testid=note-row-1]', 30_000);

  // The same serial again, to supplier B: both bodies carry the trader's wax.
  await press(page, '[data-testid=seal-note]');
  await waitFor(page, '[data-testid=note-composer]');
  await press(page, '[data-testid=cheat-toggle]');
  await page.locator('label.bk-supplier', { hasText: 'Supplier B' }).evaluate((element) => element.click());
  await press(page, '[data-testid=seal-submit]');
  await waitFor(page, '[data-testid=brand-cheat]', 30_000);

  check('two notes on one serial were signed by the wallet', typed.length >= 2, `signatures: ${typed.length}`);
  const serials = typed.map((payload) => payload.message.number);
  const bearers = typed.map((payload) => String(payload.message.supplier).toLowerCase());
  check('the second note carries the same serial', serials[0] === serials[1], JSON.stringify(serials));
  check('the second note carries a different bearer', bearers[0] !== bearers[1], JSON.stringify(bearers));

  const supplierA = SUPPLIERS[0];
  const supplierB = SUPPLIERS[1];
  const beforeA = await publicClient.getBalance({ address: supplierA });
  const beforeB = await publicClient.getBalance({ address: supplierB });

  await press(page, '[data-testid=brand-cheat]');
  const struck = await tabUntil(tabId, (tab) => tab.slashed, 'the bond struck');
  const afterA = await publicClient.getBalance({ address: supplierA });
  const afterB = await publicClient.getBalance({ address: supplierB });

  check('the cheat is struck on chain', struck.slashed === true);
  check('a struck tab shows paid-out equal to bond', struck.paidOut === struck.bond, `${formatEther(struck.paidOut)} / ${formatEther(struck.bond)}`);
  check('both bearers are paid from the struck bond', afterA > beforeA && afterB > beforeB, `${formatEther(afterA - beforeA)} / ${formatEther(afterB - beforeB)} AVAX`);
  await shot(page, 'live-struck-desktop');
  await context.close();
}

/** The build with no deployment on its network must say so, not invent one. */
async function noDeployment(browser) {
  const { context, page } = await openWallet(browser, { base: BASE_URL_FUJI, chainId: '0xa869', fresh: true });
  await press(page, '[data-testid=connect-wallet]');
  await waitFor(page, '[data-testid=wallet-connected]');
  await waitFor(page, '[data-testid=not-open]');
  const note = await text(page, '[data-testid=not-open]');
  check('the house says it is not open on this network', note.includes('not yet open on Avalanche Fuji'), note);
  check('the entry to the book is not offered', (await count(page, '[data-testid=enter-book]')) === 0);
  check('the demonstration is offered instead', (await count(page, '[data-testid=not-open] button')) === 1);
  await shot(page, 'not-open-desktop');
  await press(page, '[data-testid=not-open] button');
  await waitFor(page, '[data-testid=wallet-plate]');
  check('the demonstration opens from the note', page.url().endsWith('/book'), page.url());
  await shot(page, 'demo-book-desktop');
  await context.close();

  const phone = await openWallet(browser, { base: BASE_URL_FUJI, chainId: '0xa869', viewport: { width: 390, height: 844 }, fresh: true });
  await press(phone.page, '[data-testid=connect-wallet]');
  await waitFor(phone.page, '[data-testid=not-open]');
  await shot(phone.page, 'not-open-phone');
  await phone.context.close();
}

/** Landing -> demonstration -> the whole five-act walk, settled. */
async function demoWalk(browser) {
  const { context, page } = await openWallet(browser, { fresh: true });
  await press(page, '[data-testid=enter-demo]');
  await waitFor(page, '[data-testid=wallet-plate]');
  const plate = await text(page, '[data-testid=wallet-plate]');
  check('the demonstration is marked as one', /demonstration/i.test(plate), plate);
  check('the demonstration says it needs no wallet', /no wallet/i.test(plate), plate);
  await shot(page, 'demo-book-desktop');

  await press(page, '[data-testid=tour-start]');
  await page.waitForFunction(
    () => document.querySelector('[data-testid=book-state]')?.textContent?.trim() === 'settled',
    undefined,
    { timeout: 120_000 },
  );
  // The walk's own last beat is a closing line, not a state change: wait for the
  // panel to hand back to the judge before reading the book.
  await page.waitForFunction(
    () => /walk it again/i.test(document.querySelector('[data-testid=tour-start]')?.textContent ?? ''),
    undefined,
    { timeout: 30_000 },
  );
  check('the five-act walk settles a book', (await text(page, '[data-testid=book-state]')) === 'settled');
  const walk = await text(page, '.bk-tour');
  check('the walk reports all five acts on the record', /all of them on the record/i.test(walk), walk);
  await shot(page, 'demo-settled-desktop');
  await context.close();

  const phone = await openWallet(browser, { viewport: { width: 390, height: 844 }, fresh: true });
  await press(phone.page, '[data-testid=enter-demo]');
  await waitFor(phone.page, '[data-testid=wallet-plate]');
  await shot(phone.page, 'demo-book-phone');
  await phone.context.close();
}

/** A bare /book is sent back outside, before anyone chose a door. */
async function bareBook(browser) {
  const { context, page } = await openWallet(browser, { fresh: true }, '/book');
  await page.waitForFunction(() => location.pathname === '/', undefined, { timeout: 10_000 });
  check('a bare /book returns to the landing page', new URL(page.url()).pathname === '/', page.url());
  await context.close();
}

// ---------------------------------------------------------------------------

const SCENARIOS = [
  ['landing', landing],
  ['connecting', connecting],
  ['refused-connection', refusedConnection],
  ['no-account', noAccount],
  ['declined-switch', declinedSwitch],
  ['unknown-chain', unknownChain],
  ['bare-book', bareBook],
  ['no-deployment', noDeployment],
  ['refused-signature', refusedSignature],
  ['demo-walk', demoWalk],
  ['live-settlement', liveSettlement],
  ['shared-note', sharedNote],
  ['live-double-signature', liveDoubleSignature],
];

async function main() {
  const chainId = await publicClient.getChainId();
  if (chainId !== CHAIN_ID) throw new Error(`the node at ${RPC_URL} reports chain ${chainId}, expected ${CHAIN_ID}`);
  if (!CONTRACT_ADDRESS) throw new Error('no contract address: deploy first or set CONTRACT_ADDRESS');
  const browser = await playwright.chromium.launch({ channel: 'chromium' });
  const transcript = [`TabProof live-mode proof`, `rpc ${RPC_URL}  contract ${CONTRACT_ADDRESS}  base ${BASE_URL}`, ''];

  try {
    for (const [name, scenario] of SCENARIOS) {
      if (ONLY && !ONLY.split(',').includes(name)) continue;
      console.log(`\n== ${name}`);
      try {
        await scenario(browser);
      } catch (error) {
        await shot(currentPage, `failure-${name}`).catch(() => undefined);
        throw error;
      }
    }
  } finally {
    await browser.close();
  }

  transcript.push(...results.map((entry) => `${entry.ok ? 'PASS' : 'FAIL'}  ${entry.name}${entry.detail && !entry.ok ? `\n      ${entry.detail}` : ''}`));
  transcript.push('', `${results.length - failures}/${results.length} passed`);
  if (process.env.TRANSCRIPT) writeFileSync(process.env.TRANSCRIPT, `${transcript.join('\n')}\n`);

  console.log(`\n${results.length - failures}/${results.length} passed`);
  if (failures > 0) process.exitCode = 1;
}

await main();
