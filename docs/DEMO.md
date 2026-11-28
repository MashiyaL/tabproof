# 90-second demo script

Five track requirements, one continuous story. Stage directions in italics.

**Before you start:** `cp .env.example .env`, put the funded Fuji key in
`PRIVATE_KEY`, and open a terminal in the repository root with the wallet ready.
The app is already running from `npm run dev` in `web/`, on
`http://<this machine>:5173`.

Everything below also runs with **no wallet and no network**: the app falls back
to an in-browser demonstration ledger that signs real EIP-712 vouchers with real
hashes. Nothing on screen says "not configured" when it does.

---

## 0:00 - 0:08 · Open the bank

*Show `http://localhost:5173/`. A stone hall at night, one lamp, an open ledger
chained to the desk, and a brass counter under it.*

> "This is the house, not a dashboard. The book on the counter is the product: a
> trader's bond is a sealed bond the house holds, every voucher is a note of
> hand, and a supplier brings the note to the counter to be paid in coin."

Two brass plaques hang on the wall: **the day's walk** on the left and **the
house notice** on the right.

## 0:08 - 0:26 · Deploy, on camera, on Fuji

*Run in the terminal:*

```bash
CLOSE_GRACE=30 npm run deploy:fuji
```

*Read the address and transaction hash out loud, then open the explorer link it
prints (`https://testnet.snowtrace.io/...`). Then open **the house notice** on
the wall: it carries the network, the contract, the deployment entry and the
explorer link the app itself uses.*

> "That is the contract, mined just now on Avalanche Fuji. The timestamp on that
> transaction is public: this was built and deployed here, today. The notice
> board is where the house publishes it, so no supplier has to take the clerk's
> word for anything."

**Track requirement covered:** a working contract deployed to Fuji, with a real
transaction to prove it. The 30-second close window is a demo choice; production
would use ten minutes.

## 0:26 - 0:40 · Seal the bond

*Press **Seal the bond** on the brass counter (a 5 AVAX bond).*

> "Requirement one: the merchant locks a bond. The wax goes on, the strongbox
> shuts, and the register writes the bond, what has been paid out and what still
> stands. That is the only transaction they need today."

**Track requirement covered:** opens a bonded tab.

## 0:40 - 0:55 · Write a note, present it

*Press **Seal a note of hand**. The writing leaf shows the exact voucher, its
EIP-712 digest and the sum before anything is signed. Choose Supplier A, one
AVAX, and press **Seal the note with wax**. Then press **Present at the
counter**.*

> "Requirement two: the note is signed off chain, so writing it costs nothing
> and touches no network. Requirement three: when the bearer is ready they
> present it; the teller stamps it PAID, the margin is inked, and coin is counted
> out of the bond."

*Hover or focus the new line: the note itself slides out from under the page
with the full digest and signature on it.*

**Track requirements covered:** accepts signed off-chain vouchers, pays the
supplier on redemption.

## 0:55 - 1:05 · A second note, and a stale refusal

*Write and present a second note for Supplier B. Then open the first note's slip
and press **Present this note at the counter** again.*

> "Each note carries a rising serial. The house saw number two, so number one
> can never be paid twice. The counter turns it away and the line is struck
> through and torn: a real refusal from the contract, not a UI check."

**Track requirement covered:** the serial rule that makes notes single-use.

## 1:05 - 1:22 · Brand the cheat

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

## 1:22 - 1:35 · Close the book and take back the remainder

*Press **Begin a fresh book**, seal the bond, then **Ask to close the book**. Watch
the grace candle burn down; **Collect the remainder** is sealed shut with a
padlock and says why. Try it once while the candle burns. When the candle is out,
the clasp swings open and the plate goes live - press it.*

> "Requirement five. A close request lights a grace candle so a bearer still
> holding a note can present it first. Only when it is out does the unspent bond
> come back across the counter."

**Track requirement covered:** returns the unspent bond when the tab closes.

## 1:35 - 1:45 · Why a public chain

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

Demo mode needs no wallet and no network. Load `http://localhost:5173/` with no
wallet (or add `?mode=demo`) and every act above still runs: the in-browser
ledger signs real EIP-712 vouchers with real hashes, and the equivocation path
really slashes. The only difference is the close window, which is 10 seconds
there so it can be shown in a 90-second demo.
