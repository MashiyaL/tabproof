# TabProof

Bonded tabs for informal traders. A trader locks one bond, then pays suppliers
by signing numbered vouchers off chain, which costs nothing. A supplier redeems a
voucher against the bond when they are ready. A trader who signs two different
vouchers with the same number is caught by the signatures themselves and loses
the bond.

## How it works, in one minute

1. **The trader opens a tab** by locking a bond in the contract (`openTab`, payable).
   The bond is the ceiling of every promise made against this tab.
2. **The trader pays a supplier by signing a voucher, off chain.** A voucher names the
   supplier, an amount and a rising serial number, and carries the trader's EIP-712
   signature. Signing costs nothing and touches no one.
3. **The supplier redeems the voucher against the bond** (`redeem`). The contract checks
   the signature, the serial and the running total, then pays the supplier out of the bond
   on the spot.
4. **Serials only go up.** A voucher with an old serial is refused, so paying one supplier
   can never secretly unwind another.
5. **Double-signing is ruin.** If the trader signs two different vouchers with the same
   number, anybody can present both signatures (`reportEquivocation`). The bond is slashed:
   the two suppliers and the finder are paid from it, and the trader gets nothing.
6. **Honest closure.** The trader requests a close, a grace window passes, and the unspent
   remainder of the bond is returned (`requestClose`, `withdrawRemainder`).

The app mirrors this: a landing page with two doors, and a ledger styled as a bank's
open book. **Enter the demonstration** runs the same rules in the browser with a burner
key (no wallet, no funds); **Connect a wallet** runs it against the live contract below.

## Live deployment (Avalanche Fuji testnet)

| | |
|---|---|
| Contract | [`0xfCc6677C67B063345d7f60fA5AE3Ae7Cb0dA04d9`](https://testnet.snowtrace.io/address/0xfCc6677C67B063345d7f60fA5AE3Ae7Cb0dA04d9) |
| Deployed | 28 November 2026, 10:51:50 UTC |
| Transaction | [`0x821211bed67a1986f504a93f2691eab67d7d12c54c7b201c807a17a3ea9657ae`](https://testnet.snowtrace.io/tx/0x821211bed67a1986f504a93f2691eab67d7d12c54c7b201c807a17a3ea9657ae) |
| Settings | MIN_BOND 0.01 AVAX · CLOSE_GRACE 600 s · FINDER_FEE 2% |

Recorded in [`web/src/lib/deployments.json`](web/src/lib/deployments.json), read by the app at
start: the address is a public fact, not a configuration secret.

Built for the Avalanche Uncharted mini hackathon in Johannesburg, track 5
("bonded tabs"). Prototype only: **Avalanche Fuji testnet, test funds, no real
money, no personal data**.

- Contract: `contracts/src/TabProof.sol` (Solidity 0.8.24, no proxy, no admin, no
  external dependencies beyond a vendored forge-std)
- Voucher signing: one shared EIP-712 module, `offchain/lib/voucher.mjs`, used by
  both the Node scripts and the browser
- App: Vite + React + TypeScript. A landing page at `/` and the bonded bank at
  `/book`: an open ledger on a bank counter, with a clerk's brass counter under
  it. The book opens either from a connected wallet on the live contract, or
  from a demonstration ledger that runs in the browser with no wallet and no
  network

Why a public chain is the right tool here: [`docs/PITCH.md`](docs/PITCH.md).
How to run it: [`docs/SETUP.md`](docs/SETUP.md).
The two-minute judge script: [`docs/DEMO.md`](docs/DEMO.md).
What to press, in order, for the merchant and for the bearer: [`docs/HOW-IT-WORKS.md`](docs/HOW-IT-WORKS.md).
What the wallet is asked for, and on which networks: [`docs/WALLET.md`](docs/WALLET.md).

## What is proven today

- `forge test` green from a clean build: **54 tests**, including fuzz tests and a
  stateful invariant campaign (128 runs x 64 calls = 8192 randomised calls).
- `npm run e2e` against a fresh local anvil node: deploy, open, two supplier
  payouts, stale-serial rejection, double-signed voucher, slashing, close window
  and remainder refund, with every balance change asserted.
- `npm run build` in `web/` green, no TypeScript errors, and the bank renders
  at 1440px and 390px with no console errors.
- The wallet path, driven through an injected EIP-1193 provider against a local
  chain (`bash web/test/run-live.sh`): connect, network switch and add, a
  voucher signed with `eth_signTypedData_v4` whose digest matches the note on
  screen, a supplier paid from the bond, a struck tab at `paidOut === bond`, the
  remainder returned after the deployment's own grace, and one plain sentence
  for every refusal. The same run carries a signed note out of the merchant's
  book as one line of text and into the bearer's own wallet, which presents it
  and is paid. Screenshots and a transcript are written by the run.
- The exact Fuji deployment path rehearsed on a local anvil fork of Fuji
  (`npm run deploy:fork`): same chain id, same command, nothing broadcast.

The deployment above is live and public: the explorer's timestamp is the build's
receipt. For the on-stage demo a fresh deployment with a 30-second `CLOSE_GRACE`
can be made with one command (`CLOSE_GRACE=30 npm run deploy:fuji`); the book
reads whatever grace the deployment actually enforces.

## The five behaviours, and where each one lives

| Track requirement | Contract | Proven by |
|---|---|---|
| Opens a bonded tab | `openTab()` (payable, `MIN_BOND`, deterministic `tabId`), `topUp()` | `test_openTab_*`, `test_topUp_*`, invariant handler |
| Accepts signed payment vouchers created off chain | `redeem()` over EIP-712 `Voucher`; `hashVoucher()` / `domainSeparator()` views; `offchain/lib/voucher.mjs` | `test_redeem_*`, `test_hashVoucherMatchesEip712`, `testFuzz_alteredContentsNeverValidate`, e2e step 2 |
| Pays a supplier when a voucher is redeemed | `redeem()`, checks-effects-interactions, `call` payouts | `test_redeem_paysSupplierAndAdvancesCursor`, `testFuzz_supplierBalanceDeltaEqualsAmount`, e2e steps 4-5 |
| Punishes a trader who signs two different vouchers with the same number | `reportEquivocation()`: finder fee, supplier shares, trader gets nothing | `test_equivocation_*`, e2e steps 7-8 |
| Returns the unspent bond when the tab closes | `requestClose()` + `CLOSE_GRACE`, `withdrawRemainder()` | `test_close_*`, `test_withdraw_*`, invariant, e2e step 9 |

### How a voucher works

```solidity
struct Voucher {
    bytes32 tabId;        // binds the signature to one tab
    uint64  number;       // rising serial, unique inside the tab
    uint128 amount;       // what this voucher pays its named supplier
    uint128 runningTotal; // cumulative amount committed through this serial
    address supplier;
}
```

The trader signs the EIP-712 digest (`name "TabProof"`, `version "1"`, `chainId`,
`verifyingContract`) off chain. The contract checks the signature, the tab id,
that the serial is higher than the last one it saw, and that the running total
and the payout both fit inside the bond. Then it pays.

Custom errors carry the reason (`VoucherSerialNotIncreasing`,
`VoucherNotSignedByTrader`, `CloseGraceNotElapsed`, ...), so the front ends can
show a person something true instead of a revert blob. Signatures must be 65
bytes, `v` must be 27 or 28, high-`s` signatures are rejected, and a zero-address
recovery is refused.

## Run it

Full instructions in [`docs/SETUP.md`](docs/SETUP.md). The short version:

```bash
cd web
npm install
npm run dev        # http://localhost:5173/ (0.0.0.0:5173, viewable from Windows)
```

No wallet, no key, no `.env`. The landing page opens; **Enter the demonstration**
runs the book on the in-browser ledger: real EIP-712 signatures over a burner
key, real hashes, the contract's serial and bond rules, and a working
equivocation slash.

**Connect a wallet** is the live door: the page asks the wallet for an account,
brings it to the network the build targets (adding Avalanche Fuji when the
wallet has never heard of it), and only then opens the book. Writing a note of
hand becomes a MetaMask `eth_signTypedData_v4` request. **Copy the note** on the
slip turns a signed note into one line of text for the bearer, who pastes it
into their own book with **take in a note** and presents it from their own
wallet. Until the event-day
deployment the Fuji build says plainly that the house is not yet open on that
network and offers the demonstration instead - see
[`docs/WALLET.md`](docs/WALLET.md).

### Tests

```bash
forge test --root contracts
```

| Suite | What it covers |
|---|---|
| `test/TabProof.t.sol` | Every required behaviour and its failure paths: wrong signer, wrong chain, wrong deployment, wrong tab, reused serial, backwards serial, amount above the bond, redemption after slashing, withdrawal before grace, second withdrawal, malleable and malformed signatures, reentrancy |
| `test/TabProof.t.sol` fuzz | paid-out never exceeds the bond; a supplier's balance delta always equals the voucher amount; a signature over altered contents never validates; serials only advance |
| `test/TabProofInvariant.t.sol` | Random sequences of opens, top-ups, redemptions, equivocations, close requests and withdrawals: `paidOut <= bond` for every tab and the contract's balance exactly covers every live tab's remaining obligation |

### End-to-end proof on a local chain

```bash
anvil                  # terminal 1
npm run e2e            # terminal 2, from the repository root
```

The script deploys a fresh contract, then prints a transcript with every balance
before and after each step: open a 5 AVAX tab, pay Supplier A 0.5, pay Supplier B
0.75, replay a stale voucher, sign two different vouchers with serial 3, redeem
one, fail to redeem the other, prove equivocation (suppliers paid, finder paid,
trader gets nothing), reject every action on the slashed tab, then run an honest
2 AVAX tab through `requestClose`, the grace window and `withdrawRemainder`. It
exits non-zero on any failed assertion. Add `--transcript <path>` to save it.

## Deploy

```bash
cp .env.example .env      # then fill PRIVATE_KEY for a live deployment
npm run deploy:local      # local anvil (anvil key 0, no .env needed)
npm run deploy:fuji       # Avalanche Fuji (PRIVATE_KEY, or a Foundry keystore account)
npm run deploy:fork       # rehearse the Fuji path on a local fork of Fuji, no public trace
```

`deploy.mjs` targets `--chain` (then `DEPLOY_CHAIN_ID`, then 31337), writes the
address into `web/src/lib/deployments.json` under that chain id, regenerates
`web/src/lib/abi.json` from the forge artifact, and prints the address, the
transaction hash, the explorer link and a ready-to-paste `VITE_CONTRACT_ADDRESS`
block. `PRIVATE_KEY` is the primary signing path; the Foundry keystore
(`--account`, `--password-file`) is a local convenience and the automatic
fallback for Fuji when no key is set.

The build targets one chain (`VITE_CHAIN_ID`, default 43113 Fuji) and picks its
contract in this order:

1. `VITE_CONTRACT_ADDRESS` from `.env` (safe to publish - it is a public address)
2. the committed address for that chain in `web/src/lib/deployments.json`
3. nothing, which is a normal state: the landing page says the house is not open
   on that network yet and offers the demonstration. No address is invented.

The mode is no longer guessed from the wallet. It comes from the door the
visitor took: **Connect a wallet** enters the book on the live contract,
**Enter the demonstration** enters the same book on the in-browser ledger, and a
direct visit to `/book` with neither is sent back to the landing page. The event
day deploy prints a 30-second `CLOSE_GRACE` variant for the demo; the default is
ten minutes, and the book reads whatever the deployment actually enforces.

## Configuration

One committed template, [`.env.example`](.env.example), at the repository root,
documents every variable with its default and purpose. Vite reads that same file
(`envDir` is the repository root), and only `VITE_`-prefixed values reach the
browser bundle, so `PRIVATE_KEY` can never end up in a page.

Organizer-supplied values (faucet, submission form, judging criteria, RPC
override, team credits, time limit) have reserved, empty slots in
[`docs/ORGANIZER-INPUTS.md`](docs/ORGANIZER-INPUTS.md). Nothing there is guessed,
and no code change is needed to fill any of them.

## Layout

```
contracts/                 Foundry project (forge-std vendored, builds offline)
  src/TabProof.sol         the contract
  test/TabProof.t.sol      unit and fuzz tests
  test/TabProofInvariant.t.sol
  script/Deploy.s.sol      forge-native deploy script
offchain/
  lib/voucher.mjs          the single EIP-712 implementation (Node + browser)
  lib/keystore.mjs         artifact, deployment record, signer helpers
  scripts/deploy.mjs       local/Fuji deploy + env block
  scripts/deploy-fork.mjs  Fuji rehearsal on a local fork
  scripts/e2e.mjs          the end-to-end transcript
web/
  src/lib/                 types, useLedger hook, demo and chain ledgers, ABI
  src/lib/wallet.ts        the wallet door: accounts, network, the entry mode
  src/lib/noteShare.ts     a signed note as one line of text, and back
  src/apps/landing/        the front door at /
  src/apps/bank/           the book at /book: hall, register, branding, counter, composer
  src/apps/bank/wallet-plate.tsx  who is connected and on what, under the plaque
  test/                    the injected-wallet proof against a local chain
  public/media/hall/       the converted art and the two ambient loops
docs/                      pitch, demo script, setup, organizer inputs
```

## Known limitations of this prototype

These are deliberate, documented tradeoffs, not surprises.

1. **Only the voucher with the highest serial can be redeemed.** A tab has one
   rising serial chain, so a later voucher supersedes an earlier one. A supplier
   who holds an unredeemed voucher and waits while the trader pays somebody else
   can end up holding a voucher that no longer redeems. The remedy that makes
   the bond answerable is the equivocation proof: if the trader double-signs a
   serial, the supplier can present both signatures, the bond is slashed and the
   suppliers are paid. The change a production version would make is
   **per-supplier serial chains** (a voucher sequence per supplier plus a
   per-supplier payout cursor), so one supplier's activity cannot invalidate
   another's voucher.
2. **The bond is the ceiling, not a guarantee.** If the trader's promises exceed
   the bond, the slash splits whatever is left between the two named suppliers
   (and the finder fee) rather than paying both in full. A larger bond buys more
   protection; the contract cannot create money.
3. **A never-used tab can be refunded immediately.** If nobody has redeemed
   against it, the trader may take the bond back without a close request. A
   supplier holding a signed but unredeemed voucher on such a tab loses it. Same
   remedy as limitation 1: redeem promptly; a production version would register
   suppliers or impose a deposit window before a refund.
4. **Anyone can report equivocation, including the trader.** A trader who reports
   their own fraud still loses the bond (only the finder fee comes back), so
   this is not profitable, but it is not blocked either.
5. **Demo mode is a faithful re-implementation, not the deployed contract.** It
   signs real EIP-712 vouchers and enforces the same rules, but it runs in the
   page. On-chain enforcement is what the forge suite and the e2e run prove.
6. **Chain-mode activity history scans a recent window** (all blocks locally,
   the last 40,000 blocks on Fuji). The tab state itself is always exact; the
   event list may omit very old activity.
7. **No admin, no upgrade, no pause.** A bug cannot be patched. That is
   deliberate for a hackathon prototype and would change before any real use.
8. **Live mode pays the three demonstration bearers that ship with the build.**
   On chain the composer offers Supplier A, B and C (anvil's funded addresses),
   because a supplier register is out of scope for this prototype. A production
   version would let a trader paste any address, or resolve a supplier's name
   from a directory.
9. **Testnet only.** Test funds, no real money, no personal data, no fiat on or
   off ramps.

## Credits

Team and credits are recorded in [`docs/ORGANIZER-INPUTS.md`](docs/ORGANIZER-INPUTS.md)
(rows 7 and 8). Those values are EMPTY until the organizers or the team fill the
matching keys in `.env`; nothing is invented here.
