# Setup

You do not need Foundry, a wallet, a private key or any configuration just to
look at TabProof. The browser builds its own ledger and signs real vouchers
locally until you give it a deployment.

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

That is it. The bank opens in **demo mode**: seal a bond, write notes of hand,
pay bearers at the counter and brand a cheating merchant, all inside the page,
with no wallet and no network. Press **Walk the book** on the left wall plaque to
watch the five behaviours run themselves. The dev server listens on `0.0.0.0:5173`, so a browser on another
machine (for example Windows while the code runs in WSL) can use the printed
network address.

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
chain the app now reads and writes the real contract; without a wallet it stays
in demo mode. `VITE_CONTRACT_ADDRESS` wins over `deployments.json`, so you can
override a committed address without editing code.

You can also force a mode with the URL: `?mode=demo` or `?mode=chain`.

## Running the tests and the end-to-end proof

These need Foundry 1.6 (which includes `forge`, `cast` and `anvil`) and Node 24.

```bash
npm test                 # forge test: unit, fuzz and invariant suites

anvil                    # terminal 1: a local chain
npm run e2e              # terminal 2: deploy, redeem, cheat, slash, close
```

`anvil` is a local test chain that starts with ten funded accounts. Nothing you
do on it touches a real network.

## Want to prove the Fuji deployment without touching Fuji?

```bash
npm run deploy:fork
```

This starts a local chain forked from Fuji's state (so the chain id stays 43113),
runs the exact Fuji deploy command against it, prints everything the real deploy
prints, and then restores `deployments.json` so the committed Fuji slot stays
empty. No transaction leaves the machine.
