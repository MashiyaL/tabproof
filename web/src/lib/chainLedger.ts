/**
 * Chain ledger: the same interface, backed by a deployed TabProof contract.
 *
 * Reads go through `VITE_RPC_URL` when configured, otherwise through the
 * wallet's own provider, so the book stays readable while the wallet is on
 * another network. Writes always go through the wallet, and every write checks
 * the network first: a voucher is never signed for a chain the deployment is
 * not on.
 */

import {
  createPublicClient,
  createWalletClient,
  custom,
  decodeEventLog,
  fallback,
  getAddress,
  http,
  parseEther,
  toEventSelector,
  toHex,
  type Abi,
  type Chain,
  type PublicClient,
  type WalletClient,
} from 'viem';

import { domain, hashVoucher, recoverVoucher, signVoucher as signTypedVoucher } from '@shared/voucher.mjs';

import abiJson from './abi.json';
import { chainInfo, FALLBACK_RPC, parseChainId, type RuntimeConfig } from './chain';
import { DEMO_TRADER_ACCOUNT } from './demoConfig';
import { ledgerError } from './errors';
import { formatEth, shortAddress } from './format';
import { defaultBond, defaultTopUp } from './funds';
import type { EquivocationProof, LedgerBackend, SignVoucherInput } from './ledger';
import type {
  Hex,
  LedgerSnapshot,
  SignedVoucher,
  TabEvent,
  TabEventType,
  Voucher,
  VoucherRecord,
} from './types';
import { walletSnapshot } from './wallet';

const ABI = abiJson as Abi;
const ZERO_SIGNATURE: Hex = '0x';
/** topic0 of `TabOpened`, so the scan can stop at the block that began the tab. */
const TAB_OPENED_TOPIC = toEventSelector(
  'event TabOpened(bytes32 indexed tabId, address indexed trader, uint128 bond)',
);

interface OnChainTab {
  trader: Hex;
  lastNumber: bigint;
  bond: bigint;
  paidOut: bigint;
  lastRunningTotal: bigint;
  closeRequestedAt: bigint;
  closeRequested: boolean;
  slashed: boolean;
  settled: boolean;
}

interface ChainRedemption {
  number: number;
  supplier: Hex;
  amount: bigint;
  runningTotal: bigint;
  voucherHash: Hex;
  at: number;
  txHash: Hex;
}

interface ChainSlash {
  number: number;
  reporter: Hex;
  supplierA: Hex;
  supplierAPaid: bigint;
  supplierB: Hex;
  supplierBPaid: bigint;
  finderFee: bigint;
  at: number;
  txHash: Hex;
}

interface RawLog {
  topics: Hex[];
  data: Hex;
  blockNumber: Hex;
  logIndex: Hex;
  transactionHash: Hex;
}

interface ChainHistory {
  events: TabEvent[];
  redemptions: ChainRedemption[];
  slashes: ChainSlash[];
}

export class ChainLedger implements LedgerBackend {
  readonly mode = 'chain' as const;

  private readonly config: RuntimeConfig;
  private readonly publicClient: PublicClient;
  private wallet: WalletClient | null = null;
  private account: Hex | null = null;
  private chainObject: Chain;
  private ready: Promise<void>;
  private signed: SignedVoucher[] = [];
  private closeGrace: number | null = null;
  /** The block span the node accepts in one `eth_getLogs`; learned on the first refusal. */
  private logRange = 2_000n;

  constructor(config: RuntimeConfig) {
    this.config = config;
    this.chainObject = chainFromId(config.chainId);
    const provider = window.ethereum;
    if (!config.rpcUrl && !provider) throw ledgerError('WalletMissing');
    // Reads go to the configured RPC first (the public Fuji node when none is
    // given), with the backup public nodes tried in order on failure, so a
    // rate-limited endpoint or a wallet on another network cannot make the
    // book unreadable.
    this.publicClient = createPublicClient({
      chain: this.chainObject,
      transport: config.rpcUrl
        ? fallback([
            http(config.rpcUrl),
            ...(FALLBACK_RPC[config.chainId] ?? [])
              .filter((url) => url !== config.rpcUrl)
              .map((url) => http(url)),
          ])
        : custom(provider!),
    }) as PublicClient;
    this.ready = this.connect();
  }

  // ------------------------------------------------------------------
  // Reads
  // ------------------------------------------------------------------

  async snapshot(): Promise<LedgerSnapshot> {
    await this.ready;
    if (!this.account) return emptyChainSnapshot(null, null);

    const trader = this.account;
    // The plate needs to know what the trader can still pay, so the balance the
    // wallet holds on this chain travels with the rest of the snapshot.
    const traderBalance = await this.readBalance(trader);
    const count = await this.read<bigint>('tabCount', [trader]);
    if (count === 0n) return emptyChainSnapshot(trader, traderBalance);

    const tabId = await this.read<Hex>('tabIdFor', [trader, count - 1n]);
    const tab = await this.read<OnChainTab>('getTab', [tabId]);
    const closeGraceSeconds = await this.readCloseGrace();
    const history = await this.loadHistory(tabId);
    const vouchers = this.buildVouchers(tabId, trader, history.redemptions);
    const slashes = history.slashes;
    const slash = slashes.length > 0 ? slashes[slashes.length - 1]! : null;
    // Two notes this session signed on one serial are already proof enough to
    // open the branding page; the slash itself happens when the wax is pressed.
    const pair = slash ? null : this.findConflictingPair();
    if (pair) {
      for (const record of vouchers) {
        if (
          record.voucher.number === pair.a.voucher.number &&
          (record.digest === pair.a.digest || record.digest === pair.b.digest)
        ) {
          record.status = 'conflicted';
        }
      }
    }

    return {
      tabId,
      trader,
      traderBalance,
      bond: tab.bond,
      paidOut: tab.paidOut,
      lastNumber: Number(tab.lastNumber),
      lastRunningTotal: tab.lastRunningTotal,
      closeRequestedAt: Number(tab.closeRequestedAt),
      closeGraceSeconds,
      slashed: tab.slashed,
      settled: tab.settled,
      vouchers,
      events: history.events,
      equivocation: slash
        ? {
            number: slash.number,
            detectedAt: slash.at,
            suppliers: [slash.supplierA, slash.supplierB],
            voucherHashes: null,
            proofA: this.signed.find((v) => v.voucher.number === slash.number) ?? null,
            proofB: [...this.signed].reverse().find((v) => v.voucher.number === slash.number) ?? null,
            reported: true,
            finder: slash.reporter,
            supplierAPaid: slash.supplierAPaid,
            supplierBPaid: slash.supplierBPaid,
            finderFee: slash.finderFee,
          }
        : pair
          ? {
              number: pair.a.voucher.number,
              detectedAt: Math.floor(Date.now() / 1000),
              suppliers: [pair.a.voucher.supplier, pair.b.voucher.supplier],
              voucherHashes: [pair.a.digest, pair.b.digest],
              proofA: pair.a,
              proofB: pair.b,
              reported: false,
              finder: null,
              supplierAPaid: 0n,
              supplierBPaid: 0n,
              finderFee: 0n,
            }
          : null,
    };
  }

  // ------------------------------------------------------------------
  // Actions
  // ------------------------------------------------------------------

  async openTab(bond: bigint = defaultBond('chain')): Promise<void> {
    await this.ready;
    await this.write('openTab', [], bond);
  }

  async topUp(amount: bigint = defaultTopUp('chain')): Promise<void> {
    await this.ready;
    const tabId = await this.currentTabId();
    await this.write('topUp', [tabId], amount);
  }

  async signVoucher(input: SignVoucherInput): Promise<SignedVoucher> {
    await this.ready;
    await this.requireTargetChain();
    const tabId = await this.currentTabId();
    const tab = await this.read<OnChainTab>('getTab', [tabId]);

    const supplier = input.supplier ?? this.traderOrThrow();
    const amount = input.amount ?? parseEther('1');
    if (amount <= 0n) throw ledgerError('ZeroAmount');
    const number = input.number ?? Number(tab.lastNumber) + 1;
    const runningTotal = input.runningTotal ?? tab.lastRunningTotal + amount;
    if (runningTotal > tab.bond) throw ledgerError('VoucherRunningTotalExceedsBond');
    if (tab.paidOut + amount > tab.bond) throw ledgerError('VoucherPayoutExceedsBond');

    const voucher: Voucher = { tabId, number, amount, runningTotal, supplier };
    const domainObject = domain(this.config.chainId, this.config.contractAddress!);
    const wallet = this.requireWallet();
    const signature = await signTypedVoucher(wallet, voucher, domainObject);
    const signer = await recoverVoucher(voucher, signature, domainObject);
    if (signer.toLowerCase() !== tab.trader.toLowerCase()) {
      throw ledgerError('VoucherNotSignedByTrader', `The wallet signed as ${signer}.`);
    }
    const signed: SignedVoucher = {
      voucher,
      signature,
      signer,
      digest: hashVoucher(voucher, domainObject),
    };
    this.signed.push(signed);
    return signed;
  }

  async signWithLocalKey(voucher: Voucher): Promise<SignedVoucher> {
    const domainObject = domain(this.config.chainId, this.config.contractAddress!);
    const signature = await signTypedVoucher(DEMO_TRADER_ACCOUNT, voucher, domainObject);
    const signer = await recoverVoucher(voucher, signature, domainObject);
    return { voucher: { ...voucher }, signature, signer, digest: hashVoucher(voucher, domainObject) };
  }

  async redeem(voucher: SignedVoucher): Promise<void> {
    await this.ready;
    // The tab comes from the note itself, not from the connected account: a
    // bearer presenting a note may not be the merchant who opened the tab, and
    // the contract pays the address written on the note either way.
    const tabId = voucher.voucher.tabId;
    await this.write('redeem', [tabId, voucher.voucher, voucher.signature]);
  }

  async reportEquivocation(proof?: EquivocationProof): Promise<void> {
    await this.ready;
    const tabId = await this.currentTabId();
    const pair = proof ?? this.findConflictingPair();
    if (!pair) throw ledgerError('EquivocationNotAvailable');
    await this.write('reportEquivocation', [
      tabId,
      pair.a.voucher,
      pair.a.signature,
      pair.b.voucher,
      pair.b.signature,
    ]);
  }

  async requestClose(): Promise<void> {
    await this.ready;
    const tabId = await this.currentTabId();
    await this.write('requestClose', [tabId]);
  }

  async withdrawRemainder(): Promise<void> {
    await this.ready;
    const tabId = await this.currentTabId();
    await this.write('withdrawRemainder', [tabId]);
  }

  /**
   * A fresh book in live mode is a new tab: the contract keeps every old one,
   * so the counter's "begin a fresh book" seals the next bond rather than
   * pretending the last one never happened.
   */
  async reset(): Promise<void> {
    this.signed = [];
    await this.ready;
    await this.openTab();
  }

  // ------------------------------------------------------------------
  // Connection
  // ------------------------------------------------------------------

  private async connect(): Promise<void> {
    if (!this.config.contractAddress) throw ledgerError('ContractMissing');

    const rpcChainId = await this.publicClient.getChainId();
    if (rpcChainId !== this.config.chainId) {
      throw ledgerError('WrongChain', `The RPC reports chain ${rpcChainId}, expected ${this.config.chainId}.`);
    }

    const provider = window.ethereum;
    if (!provider) throw ledgerError('WalletMissing');

    // Permission was granted on the landing page. Asking for the accounts
    // again is silent for a wallet that already granted it.
    let account = walletSnapshot().account;
    if (!account) {
      const accounts = (await provider.request({ method: 'eth_accounts' })) as Hex[];
      account = accounts[0] ? getAddress(accounts[0]) : null;
    }
    if (!account) throw ledgerError('WalletMissing', 'The wallet returned no account.');

    this.account = account;
    this.wallet = createWalletClient({
      account,
      chain: this.chainObject,
      transport: custom(provider),
    }) as WalletClient;
  }

  /** The wallet must be on the network the deployment lives on before signing. */
  private async requireTargetChain(): Promise<void> {
    const provider = window.ethereum;
    if (!provider) return;
    const current =
      parseChainId(await provider.request({ method: 'eth_chainId' })) ?? parseChainId(provider.chainId);
    if (current === null || current === this.config.chainId) return;
    throw ledgerError(
      'WrongChain',
      `Your wallet is on ${chainInfo(current).name}; TabProof runs on ${this.config.chain.name}.`,
    );
  }

  private async readCloseGrace(): Promise<number> {
    if (this.closeGrace !== null) return this.closeGrace;
    this.closeGrace = Number(await this.read<bigint>('CLOSE_GRACE', []));
    return this.closeGrace;
  }

  // ------------------------------------------------------------------
  // Internals
  // ------------------------------------------------------------------

  private requireAccount(): Hex {
    if (!this.account) throw ledgerError('WalletMissing');
    return this.account;
  }

  private traderOrThrow(): Hex {
    return this.requireAccount();
  }

  private requireWallet(): WalletClient {
    if (!this.wallet) throw ledgerError('WalletMissing');
    return this.wallet;
  }

  private async read<T>(functionName: string, args: readonly unknown[]): Promise<T> {
    const result = await this.publicClient.readContract({
      address: this.config.contractAddress!,
      abi: ABI,
      functionName,
      args: args as readonly unknown[],
    });
    return result as T;
  }

  /** The trader's spendable native balance, or null when the chain will not say. */
  private async readBalance(trader: Hex): Promise<bigint | null> {
    try {
      return await this.publicClient.getBalance({ address: trader });
    } catch {
      return null;
    }
  }

  private async currentTabId(): Promise<Hex> {
    const trader = this.requireAccount();
    const count = await this.read<bigint>('tabCount', [trader]);
    if (count === 0n) throw ledgerError('TabNotFound', 'Open a tab first.');
    return this.read<Hex>('tabIdFor', [trader, count - 1n]);
  }

  private async write(functionName: string, args: readonly unknown[], value?: bigint): Promise<Hex> {
    await this.requireTargetChain();
    const wallet = this.requireWallet();
    const account = this.requireAccount();
    const hash = (await wallet.writeContract({
      address: this.config.contractAddress!,
      abi: ABI,
      functionName,
      args: args as readonly unknown[],
      value,
      account,
      chain: this.chainObject,
    })) as Hex;
    const receipt = await this.publicClient.waitForTransactionReceipt({ hash });
    if (receipt.status !== 'success') {
      throw ledgerError('TransactionFailed', `Transaction ${hash} reverted.`);
    }
    return hash;
  }

  private findConflictingPair(): EquivocationProof | null {
    for (let i = 0; i < this.signed.length; i += 1) {
      for (let j = i + 1; j < this.signed.length; j += 1) {
        const a = this.signed[i]!;
        const b = this.signed[j]!;
        if (a.voucher.number === b.voucher.number && a.digest !== b.digest) return { a, b };
      }
    }
    return null;
  }

  private buildVouchers(tabId: Hex, trader: Hex, redemptions: ChainRedemption[]): VoucherRecord[] {
    const records: VoucherRecord[] = [];
    const seen = new Set<string>();

    for (const redemption of redemptions) {
      const known = this.signed.find((signed) => signed.digest === redemption.voucherHash);
      records.push({
        voucher: {
          tabId,
          number: redemption.number,
          amount: redemption.amount,
          runningTotal: redemption.runningTotal,
          supplier: redemption.supplier,
        },
        signature: known?.signature ?? ZERO_SIGNATURE,
        signer: known?.signer ?? trader,
        digest: redemption.voucherHash,
        status: 'redeemed',
        redeemedAt: redemption.at,
        note: null,
      });
      seen.add(redemption.voucherHash);
    }

    for (const signed of this.signed) {
      if (seen.has(signed.digest)) continue;
      records.push({
        ...signed,
        status: 'signed',
        redeemedAt: null,
        note: 'Signed off chain; not presented to the contract yet.',
      });
    }

    return records.sort((a, b) => a.voucher.number - b.voucher.number);
  }

  private async loadHistory(tabId: Hex): Promise<ChainHistory> {
    const latest = await this.publicClient.getBlockNumber({ cacheTime: 0 });
    const isLocal = this.config.chainId === 31337;
    // A public node caps how many blocks one `eth_getLogs` may span - Fuji's
    // public gateway allows 100 - so the window is walked in chunks and the
    // span the node accepts is remembered for the next read.
    const windowSize = isLocal ? latest : 40_000n;
    const from = latest > windowSize ? latest - windowSize : 0n;
    const logs = await this.collectLogs(tabId, from, latest);
    logs.sort((a, b) => {
      const blockDiff = Number(BigInt(a.blockNumber) - BigInt(b.blockNumber));
      return blockDiff !== 0 ? blockDiff : Number(BigInt(a.logIndex) - BigInt(b.logIndex));
    });

    const blockNumbers = [...new Set(logs.map((log) => BigInt(log.blockNumber)))];
    const times = new Map<bigint, number>();
    await Promise.all(
      blockNumbers.map(async (blockNumber) => {
        const block = await this.publicClient.getBlock({ blockNumber });
        times.set(blockNumber, Number(block.timestamp));
      }),
    );

    const events: TabEvent[] = [];
    const redemptions: ChainRedemption[] = [];
    const slashes: ChainSlash[] = [];

    for (const log of logs) {
      const blockNumber = BigInt(log.blockNumber);
      const at = times.get(blockNumber) ?? 0;
      const txHash = log.transactionHash;
      let decoded: { eventName?: string; args?: unknown };
      try {
        decoded = decodeEventLog({ abi: ABI, data: log.data, topics: log.topics as [Hex, ...Hex[]] }) as {
          eventName?: string;
          args?: unknown;
        };
      } catch (error) {
        continue;
      }
      const args = (decoded.args ?? {}) as Record<string, unknown>;
      const id = `${txHash}-${Number(BigInt(log.logIndex))}`;
      const push = (type: TabEventType, event: Omit<TabEvent, 'id' | 'type' | 'at' | 'txHash'>) => {
        events.push({ id, type, at, txHash, ...event });
      };

      switch (decoded.eventName) {
        case 'TabOpened': {
          const trader = asHex(args.trader);
          const bond = asBig(args.bond);
          push('TabOpened', {
            actor: trader,
            amount: bond,
            number: null,
            supplier: null,
            detail: `Bond of ${formatEth(bond)} locked`,
          });
          break;
        }
        case 'TabToppedUp': {
          const trader = asHex(args.trader);
          const amount = asBig(args.amount);
          const bond = asBig(args.bond);
          push('TabToppedUp', {
            actor: trader,
            amount,
            number: null,
            supplier: null,
            detail: `Bond topped up by ${formatEth(amount)} to ${formatEth(bond)}`,
          });
          break;
        }
        case 'VoucherRedeemed': {
          const number = Number(asBig(args.number));
          const supplier = asHex(args.supplier);
          const amount = asBig(args.amount);
          const runningTotal = asBig(args.runningTotal);
          const voucherHash = asHex(args.voucherHash);
          push('VoucherRedeemed', {
            actor: null,
            amount,
            number,
            supplier,
            detail: `${formatEth(amount)} paid to ${shortAddress(supplier)} for voucher #${number}`,
          });
          redemptions.push({
            number,
            supplier,
            amount,
            runningTotal,
            voucherHash,
            at,
            txHash,
          });
          break;
        }
        case 'TabSlashed': {
          const number = Number(asBig(args.number));
          const reporter = asHex(args.reporter);
          const supplierA = asHex(args.supplierA);
          const supplierAPaid = asBig(args.supplierAPaid);
          const supplierB = asHex(args.supplierB);
          const supplierBPaid = asBig(args.supplierBPaid);
          const finderFee = asBig(args.finderFee);
          const total = asBig(args.totalDistributed);
          push('TabSlashed', {
            actor: reporter,
            amount: total,
            number,
            supplier: supplierA,
            detail:
              `Voucher #${number} was signed twice: ${formatEth(supplierAPaid)} to ${shortAddress(supplierA)}, ` +
              `${formatEth(supplierBPaid)} to ${shortAddress(supplierB)}, ${formatEth(finderFee)} finder fee`,
          });
          slashes.push({
            number,
            reporter,
            supplierA,
            supplierAPaid,
            supplierB,
            supplierBPaid,
            finderFee,
            at,
            txHash,
          });
          break;
        }
        case 'CloseRequested': {
          const trader = asHex(args.trader);
          const requestedAt = Number(asBig(args.closeRequestedAt));
          const withdrawableAt = Number(asBig(args.withdrawableAt));
          push('CloseRequested', {
            actor: trader,
            amount: null,
            number: null,
            supplier: null,
            detail: `Close requested; suppliers keep ${withdrawableAt - requestedAt}s to redeem`,
          });
          break;
        }
        case 'RemainderWithdrawn': {
          const trader = asHex(args.trader);
          const amount = asBig(args.amount);
          push('RemainderWithdrawn', {
            actor: trader,
            amount,
            number: null,
            supplier: null,
            detail: `${formatEth(amount)} returned to the trader`,
          });
          break;
        }
        default:
          break;
      }
    }

    return { events, redemptions, slashes };
  }

  /**
   * The tab's logs, walking back from the newest block only as far as the
   * block that opened the tab: anything older is another tab's history.
   */
  private async collectLogs(tabId: Hex, from: bigint, latest: bigint): Promise<RawLog[]> {
    const logs: RawLog[] = [];
    let end = latest;
    while (end >= from) {
      const start = end - this.logRange + 1n > from ? end - this.logRange + 1n : from;
      let batch: RawLog[];
      try {
        batch = await this.logsBetween(tabId, start, end);
      } catch (error) {
        // A node that names its own cap saves the guesswork; otherwise halve.
        const named = namedRangeLimit(error);
        if (named !== null && named > 0n && named < this.logRange) {
          this.logRange = named;
          continue;
        }
        if (this.logRange > 1n && rangeTooLarge(error)) {
          this.logRange = this.logRange / 2n;
          continue;
        }
        throw error;
      }
      logs.push(...batch);
      const opened = batch.some((log) => log.topics[0]?.toLowerCase() === TAB_OPENED_TOPIC);
      if (opened) break;
      if (start === from) break;
      end = start - 1n;
    }
    return logs;
  }

  private async logsBetween(tabId: Hex, start: bigint, end: bigint): Promise<RawLog[]> {
    return (await this.publicClient.request({
      method: 'eth_getLogs',
      params: [
        {
          address: this.config.contractAddress!,
          // tabId is the first indexed field on every TabProof event.
          topics: [null, tabId],
          fromBlock: toHex(start),
          toBlock: toHex(end),
        },
      ],
    })) as RawLog[];
  }
}

function emptyChainSnapshot(trader: Hex | null, traderBalance: bigint | null): LedgerSnapshot {
  return {
    tabId: null,
    trader,
    traderBalance,
    bond: 0n,
    paidOut: 0n,
    lastNumber: 0,
    lastRunningTotal: 0n,
    closeRequestedAt: 0,
    closeGraceSeconds: 600,
    slashed: false,
    settled: false,
    vouchers: [],
    events: [],
    equivocation: null,
  };
}

function asBig(value: unknown): bigint {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number') return BigInt(value);
  if (typeof value === 'string' && value !== '') return BigInt(value);
  return 0n;
}

function asHex(value: unknown): Hex {
  return (typeof value === 'string' ? value : '0x') as Hex;
}

/**
 * Whether a node refused an `eth_getLogs` because the block span was too wide.
 * Public gateways word this differently; the scan only needs to know to narrow.
 */
function rangeTooLarge(error: unknown): boolean {
  for (const text of errorTexts(error)) {
    if (/block range too large|range is too large|exceeds the maximum|too many blocks|more than \d+ results/i.test(text)) {
      return true;
    }
  }
  return false;
}

/** The span a node says it accepts, when it names one in its refusal. */
function namedRangeLimit(error: unknown): bigint | null {
  for (const text of errorTexts(error)) {
    const match = text.match(
      /(?:maximum of|max(?:imum)?(?: block)? range(?: of| is)?)\s+(\d+)\s*blocks?/i,
    );
    if (match?.[1]) return BigInt(match[1]);
  }
  return null;
}

/** Every message along the cause chain, so a wrapped refusal still reads. */
function errorTexts(error: unknown): string[] {
  const texts: string[] = [];
  let current: unknown = error;
  for (let depth = 0; depth < 6 && current; depth += 1) {
    const candidate = current as { message?: string; shortMessage?: string; cause?: unknown };
    texts.push(`${candidate.shortMessage ?? ''} ${candidate.message ?? ''}`);
    current = candidate.cause;
  }
  return texts;
}

function chainFromId(chainId: number): Chain {
  const info = chainInfo(chainId);
  return {
    id: chainId,
    name: info.name,
    nativeCurrency: { name: 'Avalanche', symbol: 'AVAX', decimals: 18 },
    rpcUrls: { default: { http: [] } },
    blockExplorers: info.explorerUrl ? { default: { name: info.shortName, url: info.explorerUrl } } : undefined,
  } as Chain;
}
