# How it works

## Before you start

You need a wallet (MetaMask or any wallet that supports Avalanche Fuji) and a little test AVAX for gas. Nothing here involves real money. Two people use the same page from two different wallets: the merchant who needs credit, and the supplier who accepts his promises. One wallet can be both.

## 1. Getting in

1. Open the app's address. You land on the front page.
2. Press 'Connect a wallet'.
3. Your wallet asks for permission. Approve it.
4. If your wallet is on another network, the page asks you to switch to Avalanche Fuji C-Chain. Approve the switch; if your wallet has never seen that network, approve adding it.
5. The page opens the book and shows your address and the network at the top. Everything you press from here is a real transaction.
   - No wallet? Press 'Enter the demonstration'. Same book, same signatures, kept in this browser only, nothing sent to the network.

## 2. The merchant: putting money in

1. In the counter at the bottom, press 'Seal the bond'. A small plate asks how much to seal, in AVAX: 0.05 is offered on a live chain, and the contract takes no less than 0.01. Type the sum you want, then approve the transaction in your wallet.
   - Behind it: your bond goes to the contract, which gives you a tab. The bond is locked and public.
2. The left page is your bond register: bond sealed, paid to suppliers, still outstanding, last serial accepted, state of the book.
3. To grow the bond later, press 'add a coin to the bond', name the sum on the same plate and approve. Everything suppliers can be paid grows with it.

## 3. The merchant: writing a note of hand

Do this once per supplier you owe.

1. Press 'Seal a note of hand'.
2. Choose who it is for and type the sum.
3. Read the note the page prints: serial, sum, running total, and the digest your wallet is about to sign.
4. Press 'Seal the note with wax'. Your wallet asks you to sign a typed message, not a transaction. It costs no gas and sends nothing.
5. Approve. The note appears in the book with its serial stamped in the margin, marked UNPAID.
6. Send the note to whoever is owed it - press 'Copy the note' on the slip and it travels as a short block of text over WhatsApp or anything else. That is the payment: a promise they can prove came from you.

A serial once used is spent. The contract only accepts a serial higher than the last it saw, so suppliers should present their notes promptly.

## 4. The supplier: taking money out

Do this whenever you want to be paid.

1. Open the page from your own wallet and press 'Connect a wallet', the same steps as above.
2. Take the note in: press 'take in a note' at the top of the right page and paste the line the merchant sent you. It opens as a slip showing the sum, the promise, the digest and the signature.
3. Press 'Present at the counter' and approve the transaction.
   - Behind it: the contract checks the signature is really the merchant's, that this serial is higher than any it has accepted, and that the running total does not exceed the bond. It then pays the note's sum straight into your wallet. The sender pays gas, so you need a little test AVAX - or anyone can send it for you.
4. The book stamps PAID in the margin and counts the coin out. 'Paid to suppliers' rises and 'still outstanding' falls.

## 5. If the merchant cheats

The one trick available to a cheating merchant is signing two different notes with the same serial, one for each of two suppliers. Only one can be redeemed, so one of them is locked out. Anyone can prove it, because the proof is the two signed notes themselves.

1. Press 'Brand the cheat', which appears the moment two bodies on one serial exist.
2. The book lays both notes over each other: same number, different bodies.
3. Press the seal to brand it. Behind it: the contract checks both signatures are the merchant's, that the serials match and the bodies differ, then strikes the whole bond - a finder's fee to whoever proved it, both suppliers made whole, and the merchant gets nothing back.

## 6. Closing the book

Only the merchant can do this.

1. Press 'Ask to close the book' and approve. A grace window starts, shown as a candle burning down. Suppliers can still present notes while it burns; that is what stops a merchant shutting the book on someone mid-queue.
2. When the candle is out, press 'Collect the remainder' and approve. The contract returns the bond minus everything already paid out, and the book is settled for good.

## 7. Who can do what

| Action | Merchant | Supplier | Anyone |
|---|---|---|---|
| Seal the bond, add to it | yes | no | no |
| Write a note | yes | no | no |
| Present a note and get paid | no | yes | yes, on the supplier's behalf |
| Prove a double-signed note | no | yes | yes |
| Ask to close, collect the remainder | yes | no | no |

## 8. What each part of the page means

- The Bond Register (left page): the money side - bond sealed, paid to suppliers, still outstanding, last serial accepted, state of the book.
- The Notes of Hand (right page): the promises - one line per note with serial, bearer, sum, running total and its state (UNPAID, PAID, REFUSED, CONFLICTED).
- The counter (bottom): every action, each button dimmed until the book allows it with the reason written beneath it.
- The house notice (top right): the contract address and the network, so anyone can read the bond for themselves.
- Walk the book (top left): plays all five behaviours in order, which is what to press when someone asks what this does.
