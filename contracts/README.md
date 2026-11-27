# TabProof contracts

The Foundry project for the TabProof contract. The project README at the
repository root explains the system; this file is just the local cheat sheet.

```bash
forge build
forge test                 # unit, fuzz and invariant suites
forge script script/Deploy.s.sol --rpc-url <url> --broadcast
```

- `src/TabProof.sol` - the contract: bonded tabs, EIP-712 vouchers, equivocation
  slashing, close grace window
- `test/TabProof.t.sol` - behaviour and failure-path tests plus fuzz tests
- `test/TabProofInvariant.t.sol` - randomised action sequences, checking that
  `paidOut <= bond` and that the contract always covers every live obligation
- `script/Deploy.s.sol` - forge-native deploy (the Node script
  `offchain/scripts/deploy.mjs` is the one that also records the address for the
  web app and prints the env block)
- `lib/forge-std` - vendored, committed, so a fresh clone builds without network

Environment overrides for the deploy script: `MIN_BOND` (wei), `CLOSE_GRACE`
(seconds), `FINDER_FEE_BPS` (basis points, max 1000). Defaults are 0.01 ether,
600 seconds and 200 bps.
