# Setup

You do not need Foundry, a wallet, a private key or any configuration just to
look at TabProof. The landing page opens with no wallet at all, and **Enter the
demonstration** runs the book on a ledger the browser builds itself, signing real
vouchers locally.

**Connect a wallet** is the other door: the page asks the wallet for an account,
brings it to the network the build targets, and opens the same book on the live
contract. What the wallet is asked for is in [`WALLET.md`](WALLET.md).

## The three steps

**1. Clone and enter the repository**

```bash
git clone <repository-url> tabproof
cd tabproof
```

**2. Install the web app and start it**

```bash
cd web
npm install
npm run dev
```

**3. Open the app**

<http://localhost:5173/>

That is it. You land on the front door: the product name, one sentence on what
TabProof is, and two ways in.

- **Enter the demonstration** opens `/book` on the in-browser ledger: seal a
  bond, write notes of hand, pay bearers at the counter and brand a cheating
  merchant, all inside the page, with no wallet and no network. Press **Walk the
  book** on the left wall plaque to watch the five behaviours run themselves.
- **Connect a wallet** opens `/book` on the live contract, once the wallet is on
  the network this build targets. Until a deployment exists for that network the
  page says so and offers the demonstration instead.

The footer of the front door carries **How it works**, a page at
`/how-it-works` with the same steps as
[`HOW-IT-WORKS.md`](HOW-IT-WORKS.md): what the merchant presses, what the bearer
presses, and what each part of the book means. It is a plain page, readable on a
phone, with a way back to the front door.

A direct visit to `/book` without taking either door goes back to the landing
page: the book never opens on an empty account nobody asked for.

The dev server listens on `0.0.0.0:5173`, so a browser on another machine (for
example Windows while the code runs in WSL) can use the printed network address.

No `.env` file is needed for any of the above.

## To run against a live chain instead

This part needs a bit more: a key, a funded account and (for tests or deploying
your own contract) Foundry. Foundry is a toolkit that compiles Solidity and runs
a local chain; you do not need to know it to use the app.

**1. Create your configuration file**

```bash
cp .env.example .env
```

Open `.env` and fill in what you need. Every value is optional and documented in
the file. For a live deployment the two that matter are:

```bash
PRIVATE_KEY=0x...        # an account holding test AVAX, never a mainnet key
DEPLOY_CHAIN_ID=43113    # 43113 = Avalanche Fuji, 31337 = local anvil
```

Test AVAX comes from the Avalanche faucet; see `docs/ORGANIZER-INPUTS.md` for the
organizer-provided link when it is published.

**2. Install the script dependencies once**

```bash
cd offchain
npm install
```

**3. Deploy**

From the repository root:

```bash
npm run deploy:local    # local anvil on 127.0.0.1:8545, uses anvil's first key
npm run deploy:fuji     # Avalanche Fuji, uses PRIVATE_KEY from .env
```

Each command prints the contract address, the transaction hash, the explorer
link and a ready-to-paste `VITE_CONTRACT_ADDRESS` block. It also writes the
address into `web/src/lib/deployments.json`.

**4. Point the app at it**

Paste the printed block into `.env` at the repository root:

```bash
VITE_CHAIN_ID=43113
VITE_CONTRACT_ADDRESS=0x...
VITE_RPC_URL=https://api.avax-test.network/ext/bc/C/rpc
```

Restart `npm run dev` (Vite reads `.env` once at startup). With a wallet on that
chain, **Connect a wallet** on the landing page now enters the live book and
every action becomes a MetaMask request, including the EIP-712 voucher
signature. `VITE_CONTRACT_ADDRESS` wins over `deployments.json`, so you can
override a committed address without editing code.

The build targets one chain. `VITE_CHAIN_ID` chooses it (default `43113`,
Avalanche Fuji), and the connect flow brings the wallet to that chain, adding it
to the wallet when the wallet has never seen it.

## Running the tests and the end-to-end proof

These need Foundry 1.6 (which includes `forge`, `cast` and `anvil`) and Node 24.

```bash
npm test                 # forge test: unit, fuzz and invariant suites

anvil                    # terminal 1: a local chain
npm run e2e              # terminal 2: deploy, redeem, cheat, slash, close
```

`anvil` is a local test chain that starts with ten funded accounts. Nothing you
do on it touches a real network.

### The wallet path, in a real browser

The e2e script proves the contract. This proves the page:

```bash
cd web
bash test/run-live.sh
```

It starts `anvil`, deploys with a three-second close grace, builds one app for
the local chain and one for Fuji with no contract, serves both, and drives them
in Chromium through an injected EIP-1193 provider that forwards to the chain and
answers `eth_signTypedData_v4` with the trader's key. The run asserts the chain,
not the copy: the bond grows, the supplier's balance rises by the voucher
amount, a struck tab shows paid-out equal to bond, the remainder comes back after
the grace the deployment sets. It also checks every failure path (declined
connection, no account, declined switch, unknown chain, no deployment on the
target chain) and that the demonstration still walks its five acts to a settled
book. One more scene copies a signed note out of the merchant's book as one line
of text, pastes it into a second wallet's book through **take in a note**, and
presents it from that wallet, so the bond pays a bearer who never held the tab.
Screenshots and a transcript land in `/tmp/tabproof-live` by default.

`SKIP_BUILD=1` reuses the last pair of builds, and `ONLY=<scenario>` runs a
single scenario, when iterating on the page or the proof.

## Want to prove the Fuji deployment without touching Fuji?

```bash
npm run deploy:fork
```

This starts a local chain forked from Fuji's state (so the chain id stays 43113),
runs the exact Fuji deploy command against it, prints everything the real deploy
prints, and then restores `deployments.json` so the committed Fuji slot stays
empty. No transaction leaves the machine.
