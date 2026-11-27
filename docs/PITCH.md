# Why TabProof needs a public chain

## The problem, in plain words

An informal trader on a Johannesburg pavement does not have enough cash to pay
every supplier for every sale. Paying separately for each sale is slow and
expensive, and a supplier will not hand over stock against a promise from
somebody they have only known for a few weeks. So the day runs on trust and a
notebook: the supplier writes down what they handed over, the trader promises to
settle later, and if they disagree at the end of the month, each side has only
its own page.

The trader is not necessarily dishonest. Often they simply cannot prove they are
good for the money, and the supplier cannot prove what was promised. Both sides
lose: the supplier charges more for the risk, and the trader cannot grow.

## What the contract changes

The trader locks a **bond** in a contract once - say a day's worth of stock.
After that, paying a supplier costs nothing: the trader signs a small numbered
voucher off chain and hands it over. The voucher says "voucher 7 of this tab
pays supplier B 0.4 AVAX, and the running total I have committed so far is 1.25".
The signature is a real cryptographic signature, and checking it takes a second.

The supplier redeems the voucher at the contract whenever they like and is paid
out of the bond. At the end of the day the trader closes the tab and takes back
whatever was not spent.

## Why a public chain, specifically

1. **The supplier does not have to trust the trader, or a middleman, about the
   money.** The bond sits in a contract that anyone can read. Before accepting a
   voucher the supplier can check two facts without asking permission: the bond
   is funded, and the signature belongs to the trader of that tab.

2. **The record cannot be quietly edited by the stronger party.** Voucher
   numbers are recorded in the contract as they are redeemed. If the trader
   signs two different vouchers with the same number, both signatures exist and
   can be presented by anyone. A notebook can be changed; two signed messages
   cannot.

3. **The punishment is automatic and equal.** When someone proves a
   double-signed voucher, the remaining bond is split: a finder's fee to whoever
   proved it, the rest to the suppliers named on the two vouchers, nothing to
   the trader. No arbitrator, no waiting, no favour.

4. **Paying a supplier costs the trader no gas.** Vouchers are signed off chain,
   so a whole day of sales needs one bond transaction, not one transaction per
   sale. That is the difference between a system a small trader can afford and
   one they cannot.

5. **Both sides keep the same evidence.** The supplier's phone holds a signed
   voucher; the chain holds the bond and the used serial numbers. If there is a
   dispute, there is a single public version of events.

A database run by one shop would do some of this for its own customers. It fails
at the edge that matters here: a supplier dealing with several traders, none of
whom they fully trust, cannot be asked to trust each trader's private database,
and a trader should not have to hand a supplier control of their books. A public
chain is the neutral ledger both sides can read and neither can rewrite.

## What this prototype is not

It is not a bank, a credit score or a promise of real money. It is a testnet
prototype: test funds only, no personal data, no fiat. The bond only protects a
supplier up to its size, and (as the README says plainly) a supplier has to
redeem promptly because only the highest voucher number the contract has seen
can be redeemed. The equivocation proof is what makes the bond answerable when a
trader tries to play two suppliers against each other, and per-supplier voucher
chains are the first change a production version would make.
