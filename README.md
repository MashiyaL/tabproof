# TabProof

Bonded tabs for informal traders. A trader locks one bond, then pays suppliers
by signing numbered vouchers off chain, which costs nothing. A supplier redeems a
voucher against the bond when they are ready. A trader who signs two different
vouchers with the same number is caught by the signatures themselves and loses
the bond.

Built for the Avalanche Uncharted mini hackathon in Johannesburg, track 5
("bonded tabs"). Prototype only: **Avalanche Fuji testnet, test funds, no real
money, no personal data**.

- Contract: `contracts/src/TabProof.sol` (Solidity 0.8.24, no proxy, no admin, no
  external dependencies beyond a vendored forge-std)
- Voucher signing: one shared EIP-712 module, `offchain/lib/voucher.mjs`, used by
  both the Node scripts and the browser
- App: Vite + React + TypeScript. One screen, the bonded bank: an open ledger
  on a bank counter, with a clerk's brass counter under it. It runs on an
  in-browser demo ledger with no wallet and no network, and on chain when a
  wallet and a deployed contract are present

Why a public chain is the right tool here: [`docs/PITCH.md`](docs/PITCH.md).
How to run it: [`docs/SETUP.md`](docs/SETUP.md).
The 90-second judge script: [`docs/DEMO.md`](docs/DEMO.md).

## What is proven today

- `forge test` green from a clean build: **54 tests**, including fuzz tests and a
  stateful invariant campaign (128 runs x 64 calls = 8192 randomised calls).
- `npm run e2e` against a fresh local anvil node: deploy, open, two supplier
  payouts, stale-serial rejection, double-signed voucher, slashing, close window
  and remainder refund, with every balance change asserted.
- `npm run build` in `web/` green, no TypeScript errors, and the bank renders
  at 1440px and 390px with no console errors.
- The exact Fuji deployment path rehearsed on a local anvil fork of Fuji
  (`npm run deploy:fork`): same chain id, same command, nothing broadcast.

The Fuji deployment itself is intentionally not done in this repository: the
team deploys **on the event day** so the deploy transaction's public timestamp
proves when it was built. Until then `web/src/lib/deployments.json` has an empty
Fuji address and the app runs in demo mode - that is a normal state, not an
error.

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

No wallet, no key, no `.env`. The app runs the demo ledger: real EIP-712
signatures over a burner key, real hashes, the contract's serial and bond rules,
and a working equivocation slash.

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

The app picks its contract in this order:

1. `VITE_CONTRACT_ADDRESS` from `.env` (safe to publish - it is a public address)
2. the committed address for that chain in `web/src/lib/deployments.json`
3. demo mode

Auto mode uses the live contract only when a wallet is present **and** an address
is configured. `?mode=demo` and `?mode=chain` force a mode. The event-day deploy
prints a 30-second `CLOSE_GRACE` variant for the demo; the default is ten
minutes.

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
  src/apps/crimson/        the bank: hall, book, branding, counter, composer
  public/media/crimson/    the converted art and the two ambient loops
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
8. **Testnet only.** Test funds, no real money, no personal data, no fiat on or
   off ramps.

## Credits

Team and credits are recorded in [`docs/ORGANIZER-INPUTS.md`](docs/ORGANIZER-INPUTS.md)
(rows 7 and 8). Those values are EMPTY until the organizers or the team fill the
matching keys in `.env`; nothing is invented here.
