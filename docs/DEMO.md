# 90-second demo script

Five track requirements, one continuous story. Stage directions in italics.

**Before you start:** `cp .env.example .env`, put the funded Fuji key in
`PRIVATE_KEY`, and open a terminal in the repository root with the wallet ready.
The app is already running from `npm run dev` in `web/`, on
`http://<this machine>:5173`.

---

## 0:00 - 0:08 · Open the chooser

*Show `http://localhost:5173/`.* Two front ends, one bonded tab. Point at the
chain and contract strip along the bottom.

> "A trader locks a bond once, then pays suppliers with free signed vouchers.
> One tab, seen two ways."

## 0:08 - 0:26 · Deploy, on camera, on Fuji

*Run in the terminal:*

```bash
CLOSE_GRACE=30 npm run deploy:fuji
```

*Read the address and transaction hash out loud, then open the explorer link it
prints (`https://testnet.snowtrace.io/...`) and show the freshly mined deploy
transaction.*

> "That is the contract, mined just now on Avalanche Fuji. The timestamp on that
> transaction is public: this was built and deployed here, today. The deployment
> also wrote the address into the app's deployment record."

**Track requirement covered:** a working contract deployed to Fuji, with a real
transaction to prove it. The 30-second close window is a demo choice; production
would use ten minutes.

## 0:26 - 0:40 · Open a bonded tab

*Click **Open Aurora**. Press **Open tab** (a 5 AVAX bond). Keep the
transaction link visible.*

> "Requirement one: the trader locks a bond. That is the only transaction they
> need today. The bond is now the collateral behind every promise that follows."

**Track requirement covered:** opens a bonded tab.

## 0:40 - 0:55 · Sign a voucher off chain, redeem it

*Press **Sign voucher** for Supplier A, amount 0.5. Show the voucher JSON, the
digest and the signature. Then press **Redeem**.*

> "Requirement two: the voucher is signed off chain, so creating it costs
> nothing and touches no network. Requirement three: when the supplier is ready,
> they redeem it and the contract pays them out of the bond. The contract checked
> the trader's signature against the tab before paying a wei."

**Track requirements covered:** accepts signed off-chain vouchers, pays the
supplier on redemption.

## 0:55 - 1:05 · A second supplier, and a stale replay

*Sign and redeem a second voucher for Supplier B. Then press **Redeem** on the
first voucher again.*

> "Each voucher carries a rising number. The contract saw number two, so number
> one can never be paid twice. This rejection is a real revert, not a UI check."

**Track requirement covered:** the serial rule that makes vouchers single-use.

## 1:05 - 1:22 · Catch the cheating trader

*Sign two different vouchers with the **same number** for Supplier A and
Supplier C. Redeem Supplier A's copy. Then press **Report fraud**.*

> "Requirement four. The trader signed number three twice, once for each
> supplier. Supplier A got paid, so Supplier C's voucher is now stale. But C
> holds a second signature over a different voucher with the same number, and
> that is proof. The bond is slashed: both suppliers are paid, the finder earns
> a fee, and the trader gets nothing back. Anyone could have reported this; no
> court and no admin is involved."

**Track requirement covered:** punishes a trader who signs two vouchers with the
same number.

## 1:22 - 1:35 · Close an honest tab and take back the remainder

*Press **New tab** (2 AVAX), sign and redeem one voucher, press **Request
close**. Try **Withdraw** once; it is refused with the seconds remaining in the
window. Wait for the 30 seconds to pass, then press **Withdraw**.*

> "Requirement five. A close request starts a grace window so a supplier who is
> still holding a voucher can redeem before the trader takes the rest back. Only
> after the window closes does the unspent bond return to the trader."

**Track requirement covered:** returns the unspent bond when the tab closes.

## 1:35 - 1:45 · Why a public chain

> "The supplier never had to trust the trader or a middleman: they can read the
> bond and verify the signature themselves. The record of used voucher numbers
> cannot be edited by the side with more power. And the punishment for cheating
> is automatic. Two honest limits: only the highest voucher number can be
> redeemed, so suppliers should settle promptly - and that is exactly the hole
> the equivocation proof fills."

---

## If the wifi dies

Demo mode needs no wallet and no network. Open `http://localhost:5173/?mode=demo`
(or simply load the app with no wallet installed) and run the same steps: the
in-browser ledger signs real EIP-712 vouchers with real hashes, and the
equivocation path really slashes. The only difference is the close window, which
is 10 seconds there so it can be shown in a 90-second demo.
