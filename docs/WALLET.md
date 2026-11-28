# The wallet

TabProof asks a wallet for two things: an account, and a signature over a
voucher. It never asks for a private key, never keeps a key, and never sends
anything but public data to the page.

## What the front door does

`/` is the landing page. **Connect a wallet** asks for accounts
(`eth_requestAccounts`). If the wallet comes back on a network this build does
not run on, the page asks the wallet to switch (`wallet_switchEthereumChain`).
If the wallet has never heard of that network, it asks to add it
(`wallet_addEthereumChain`) with the values below, then switches.

The landing page names the network this build targets and the wallet's own
network in plain words. Nothing is read from a wallet until the visitor presses
the button.

A wallet that is already connected on this page is picked up silently on the
next visit (`eth_accounts`), so a reload does not ask twice. **Disconnect** asks
the wallet to revoke the permission where the wallet supports
(`wallet_revokePermissions`) and forgets the account here either way.

## The networks

| Network | Chain id | RPC | Explorer | In this build |
|---|---|---|---|---|
| Avalanche Fuji C-Chain | 43113 (`0xa869`) | `https://api.avax-test.network/ext/bc/C/rpc` | `https://testnet.snowtrace.io` | the product's target |
| Avalanche C-Chain | 43114 (`0xa86a`) | `https://api.avax.network/ext/bc/C/rpc` | `https://snowtrace.io` | named, not deployed |
| Avalanche Local (anvil) | 31337 (`0x7a69`) | `http://127.0.0.1:8545` | - | the proof build only |

The build targets one chain, chosen at build time by `VITE_CHAIN_ID` (default
`43113`, Fuji). The connect flow always brings the wallet to **that** chain, so a
wallet on Ethereum mainnet is asked to move to Fuji, and a wallet on Fuji is
never quietly moved somewhere else.

`AVAX` is the native currency on all three.

### Adding Fuji to a wallet by hand

MetaMask and most wallets accept these values under "Add network" / "Add a
network manually":

| Field | Value |
|---|---|
| Network name | `Avalanche Fuji C-Chain` |
| New RPC URL | `https://api.avax-test.network/ext/bc/C/rpc` |
| Chain ID | `43113` |
| Currency symbol | `AVAX` |
| Block explorer URL | `https://testnet.snowtrace.io` |

The connect flow does this for you when the wallet reports an unknown chain
(EIP-1193 error `4902`); the table is here for wallets that do not support
`wallet_addEthereumChain`.

## What the wallet is asked to sign

Two things, and only ever in the book behind the front door:

1. **Contract transactions** when the tab is opened, topped up, a voucher is
   redeemed, an equivocation is reported, a close is requested or the remainder
   is collected. These are ordinary `eth_sendTransaction` calls to the TabProof
   contract.
2. **One voucher, as EIP-712 typed data** (`eth_signTypedData_v4`) when a note
   of hand is sealed. Writing a voucher costs no gas and sends nothing to the
   network; the signature is what turns a promise into something a supplier can
   redeem.

The typed data the wallet is shown:

```
domain: { name: "TabProof", version: "1", chainId: <build chain id>,
          verifyingContract: <TabProof address> }
primaryType: "Voucher"
types: { Voucher: [
  { name: "tabId",        type: "bytes32" },
  { name: "number",       type: "uint64"  },
  { name: "amount",       type: "uint128" },
  { name: "runningTotal", type: "uint128" },
  { name: "supplier",     type: "address" },
] }
```

The composer prints the same digest before the wax is pressed, so the note on
screen and the request in the wallet are the same bytes. The contract recovers
the signer and refuses a voucher that was not signed by the tab's trader.

## A note that travels

A voucher is a bearer promise: the signature is the payment, the note is not
secret, and the two parties are usually not on the same browser. **Copy the
note** on a note's slip puts it on the clipboard as one short line:

```
tabproof:v1:<base64url of {t: tab, n: serial, a: sum, r: running total,
                          s: supplier address, g: signature}>
```

The bearer presses **take in a note** at the top of the right page, pastes the
line, and the book identifies it against its own domain (the build's chain and
contract), so the digest it shows is the digest the merchant's wallet signed.
Pressing it opens the slip, and **Present at the counter** is an ordinary
`redeem(tabId, voucher, signature)` transaction from the bearer's own wallet:
the contract pays the address written on the note and the sender only pays gas.
A line that is not a note is answered with one plain sentence, never a parse
error, and a note already in the book is not taken in twice.

In live mode the tab comes from the note, not from the connected account, so a
bearer who never opened a tab can present one. The merchant's own page still
reads its own tab; the bearer's page shows the notes they took in.

## The three states the front door shows

| State | What the visitor sees |
|---|---|
| Wallet connected, contract deployed on this network | the address in a brass cartouche, the network in words, and **Enter the book** |
| Wallet connected, no contract on this network | "The house is not yet open on Avalanche Fuji C-Chain" and a way into the demonstration. No address is invented, and nothing looks broken |
| Wallet on another network | exactly which network it is on, exactly which one TabProof needs, and **Switch to ...** |

A refused connection, a declined switch, a wallet that returns no account and a
wallet that refuses the signature each produce one plain sentence on the page.
No stack trace, no error code.

## Live mode, proven end to end

`web/test/` drives the real page through an injected EIP-1193 provider that
forwards to a local chain, so the wallet path is exercised rather than assumed:

```bash
cd web
bash test/run-live.sh
```

The script starts `anvil`, deploys TabProof with a three-second close grace,
builds the app for chain 31337 and a second build for Fuji with no contract,
serves both, and runs `test/live-mode.mjs`. It asserts what the chain says, not
what the page says: the bond grows on top-up, the wallet's typed-data digest is
the digest printed on the note, the supplier's balance rises by the voucher
amount on redemption, a struck tab shows `paidOut === bond`, and the remainder
comes back after the grace the deployment itself sets.

It also covers the failure paths: a declined connection, a wallet with no
account, a declined network switch, a wallet that has never heard of the chain
(so the page has to add it), a build with no deployment on its network, a
refused signature, and a bare `/book` visit with no entry. A note that travels
is proven too: copied from the merchant's slip, pasted into a second wallet
through **take in a note**, with the same digest and a real payout to that
wallet. Screenshots and a transcript land in `$OUT` (default
`/tmp/tabproof-live`).

The same proof can be pointed at a real build:

```bash
npm run deploy:local                       # from the repository root
CONTRACT_ADDRESS=0x... RPC_URL=http://127.0.0.1:8545 \
  BASE_URL=http://127.0.0.1:5173 node web/test/live-mode.mjs
```

## Try it by hand on Fuji

1. Build the app for Fuji and serve it (`npm run dev` uses `VITE_CHAIN_ID` from
   `.env`; the default is 43113).
2. Open `/`, press **Connect a wallet**, and approve the connection. MetaMask
   offers to switch to Fuji if it is on another chain; approve that too.
3. Until the event-day deployment, the page then says the house is not open on
   this network yet. That is the truth, not a failure: `deployments.json` has an
   empty Fuji slot and no address is invented.
4. After `npm run deploy:fuji` and a rebuild, the same button sequence enters the
   book, and every action in `docs/DEMO.md` runs through MetaMask instead of the
   demonstration ledger.

Test AVAX comes from the Avalanche faucet; the organizer-provided link lives in
`docs/ORGANIZER-INPUTS.md`.
