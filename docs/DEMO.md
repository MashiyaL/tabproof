# Demo script

Five track requirements, one continuous story. Stage directions in italics.

**Before you start:** `cp .env.example .env`, put the funded Fuji key in
`PRIVATE_KEY`, deploy (`npm run deploy:fuji`), then start `npm run dev` in
`web/` so the page picks up the address. Open
`http://<this machine>:5173` with the wallet ready.

The route through the page is always the same: **landing page → connect a wallet
or enter the demonstration → the book at `/book`**. The landing page never shows
a ledger or an empty account; the book only opens after one of the two doors.

Everything below also runs with **no wallet and no network**: **Enter the
demonstration** opens the same book on an in-browser ledger that signs real
EIP-712 vouchers with real hashes. Nothing on screen says "not configured" when
it does.

---

## 0:00 - 0:12 · The front door

*Show `http://localhost:5173/`. A stone hall at night, one lamp, a slow light
moving through the dust, the product name over one sentence.*

> "TabProof. A trader's promise becomes payable because it is backed by a bond
> anyone can check. Three things the contract actually does: the bond is public,
> a voucher costs the trader nothing to write, and a serial signed twice costs
> the cheat the bond."

*Point at the two actions.*

> "Two ways in. Connect a wallet puts your own account at the counter. Enter the
> demonstration runs the whole book in this browser, no wallet and no network."

*Point at the footer.* "If someone at the table wants the steps in writing, the
footer's **How it works** page is the whole book, readable on their phone."

## 0:12 - 0:30 · Deploy, on camera, on Fuji

*Run in the terminal:*

```bash
CLOSE_GRACE=30 npm run deploy:fuji
```

*Read the address and transaction hash out loud, then open the explorer link it
prints (`https://testnet.snowtrace.io/...`). The app reads that address from
`web/src/lib/deployments.json`; restart `npm run dev` if it was already running.*

> "That is the contract, mined just now on Avalanche Fuji. The timestamp on that
> transaction is public: this was built and deployed here, today. The house
> notice inside the book publishes the same address, so no supplier has to take
> the clerk's word for anything."

**Track requirement covered:** a working contract deployed to Fuji, with a real
transaction to prove it. The 30-second close window is a demo choice; production
would use ten minutes.

## 0:30 - 0:44 · Connect the wallet

*Press **Connect a wallet**. MetaMask asks for the account; approve it. If it is
on another network, approve the switch to Avalanche Fuji - the page names both
networks and asks for exactly that switch.*

> "The page asks for an account and nothing else. It brings the wallet to the
> network this build runs on, then opens the book on the live contract.
> Everything after this is signed by this wallet: every transaction, and every
> voucher as EIP-712 typed data."

*Inside the book, point at the brass plate under the plaque: the address, the
network in words, and the way out.*

> "That slip is the honest part: who is at the counter, on what network. The
> demonstration's plate says it is a demonstration, in different metal, so a
> demo book can never be mistaken for a live one."

*If the house is not yet deployed on the chain the wallet is on, the landing
page says so in one sentence and offers the demonstration. Take that door and
say:*

> "No contract on this network yet, so it says so plainly and hands you the
> demonstration. Same book, same rules, same signatures, inside the page."

**Track requirement covered:** the app is a product with a wallet, not a
demonstration with a wallet-shaped hole.

## 0:44 - 0:56 · Seal the bond

*Press **Seal the bond** on the brass counter (a 5 AVAX bond), and approve the
transaction in the wallet.*

> "Requirement one: the merchant locks a bond. The wax goes on, the strongbox
> shuts, and the register writes the bond, what has been paid out and what still
> stands. That is the only transaction they need today."

**Track requirement covered:** opens a bonded tab.

## 0:56 - 1:12 · Write a note, present it

*Press **Seal a note of hand**. The writing leaf shows the exact voucher, its
EIP-712 digest and the sum before anything is signed. Choose Supplier A, one
AVAX, and press **Seal the note with wax** - in live mode the wallet shows its
own typed-data screen, and the digest it binds is the digest printed on the
leaf. Then press **Present at the counter** and approve.*

> "Requirement two: the note is signed off chain, so writing it costs nothing
> and touches no network - but it is the wallet's own signature, and the digest
> is on the page before the wax goes on. Requirement three: when the bearer is
> ready they present it; the teller stamps it PAID, the margin is inked, and
> coin is counted out of the bond."

*Hover or focus the new line: the note itself slides out from under the page
with the full digest and signature on it.*

**Track requirements covered:** accepts signed off-chain vouchers, pays the
supplier on redemption.

*Optional, if a second device is at hand:* open the note's slip and press
**Copy the note** - it is now one line of text. In a second browser with a
second wallet, press **Connect a wallet**, then **take in a note** at the top of
the right page and paste the line. The note opens in that book with the same
digest, stamped UNPAID, and **Present at the counter** pays that wallet from the
bond. This is the two-party trade: the merchant wrote a promise, the bearer
carried it and was paid, and neither trusted the other's screen.

## 1:12 - 1:22 · A second note, and a stale refusal

*Write and present a second note for Supplier B. Then open the first note's slip
and press **Present this note at the counter** again.*

> "Each note carries a rising serial. The house saw number two, so number one
> can never be paid twice. The counter turns it away and the line is struck
> through and torn: a real refusal from the contract, not a UI check."

**Track requirement covered:** the serial rule that makes notes single-use.

## 1:22 - 1:37 · Brand the cheat

*Press **Seal a note of hand**, tick the temptation at the top - it writes the
new note on a serial that is already promised - and seal it. The book lays both
bodies on the same page with the same serial. Press the wax: **press to brand**.*

> "Requirement four. The merchant signed one number twice, for two different
> bearers. The iron comes down, the page scorches, and the house reads the two
> bodies: the bond is struck, the finder takes two in the hundred, both bearers
> are made whole, and the merchant's share is struck to nothing. Anyone could
> have brought that pair in; no court and no admin is involved."

**Track requirement covered:** punishes a trader who signs two vouchers with the
same number.

## 1:37 - 1:50 · Close the book and take back the remainder

*Press **Begin a fresh book** (in live mode that seals the next bond - the
contract keeps every tab), then **Ask to close the book**. Watch the grace
candle burn down; **Collect the remainder** is sealed shut with a padlock and
says why. Try it once while the candle burns. When the candle is out, the clasp
swings open and the plate goes live - press it.*

> "Requirement five. A close request lights a grace candle so a bearer still
> holding a note can present it first. Only when it is out does the unspent bond
> come back across the counter. The candle is the network's own term: the book
> reads the grace this deployment enforces, not one it assumes."

**Track requirement covered:** returns the unspent bond when the tab closes.

## 1:50 - 2:00 · Why a public chain

> "The bearer never had to trust the merchant or a middleman: they can read the
> bond, the serial and every payout at that address themselves, and the signature
> is theirs to check. And the punishment for cheating is automatic. Two honest
> limits: only the highest serial can be redeemed, so bearers should present
> promptly - and that is exactly the hole the two bodies close."

---

## The five acts in one press

*If you would rather not drive it by hand, press **Walk the book** on the left
wall plaque.* It plays the five behaviours in order through the same real
actions - real signatures, real slashing, the real grace candle - with a step
counter and one line of narration each. It can be paused or stopped, and a step
that fails stops the walk with the reason instead of drifting.

## If the wifi dies

The demonstration needs no wallet and no network. Load
`http://localhost:5173/`, press **Enter the demonstration**, and every act above
still runs: the in-browser ledger signs real EIP-712 vouchers with real hashes,
and the equivocation path really slashes. The only difference is the close
window, which is 10 seconds there so it can be shown in a two-minute demo.

## Leaving, and coming back

The plate under the plaque says who is connected and on what. **Disconnect**
forgets the wallet here (and asks the wallet to revoke the permission where it
can); the demonstration's plate says **leave the book**. Both return you to the
front door, and a bare visit to `/book` always goes back there too.
