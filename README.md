# TabProof

Bonded tabs for informal traders: a trader locks a bond once, then pays suppliers
by signing numbered vouchers off-chain. A supplier redeems a voucher against the
bond when ready.

Avalanche Fuji testnet (chain ID 43113). Prototype only - test funds, no real money.

## Layout

- `contracts/` - Foundry project: the TabProof contract, tests and deploy scripts
- `offchain/` - voucher signing helpers and end-to-end scripts
- `web/` - the front ends (`/` chooser, `/aurora`, `/crimson`)
