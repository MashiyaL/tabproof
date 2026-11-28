/**
 * How it works: the whole book in the order a person uses it.
 *
 * A plain page, not a modal: a judge can open it on a phone at the demo table,
 * read what to press, and come back to the front door. The same words live in
 * docs/HOW-IT-WORKS.md.
 */

import { Link } from 'react-router-dom';

import { Hall } from '../bank/hall';
import { Crest, Rule } from '../bank/ornaments';
import '../bank/bank.css';
import './how-it-works.css';

const SECTIONS = [
  {
    number: '1',
    title: 'Getting in',
    steps: [
      'Open the app’s address. You land on the front page.',
      'Press ‘Connect a wallet’.',
      'Your wallet asks for permission. Approve it.',
      'If your wallet is on another network, the page asks you to switch to Avalanche Fuji C-Chain. Approve the switch; if your wallet has never seen that network, approve adding it.',
      'The page opens the book and shows your address and the network at the top. Everything you press from here is a real transaction.',
    ],
    aside: 'No wallet? Press ‘Enter the demonstration’. Same book, same signatures, kept in this browser only, nothing sent to the network.',
  },
  {
    number: '2',
    title: 'The merchant: putting money in',
    steps: [
      'In the counter at the bottom, press ‘Seal the bond’. Approve the transaction in your wallet. Behind it: your bond goes to the contract, which gives you a tab. The bond is locked and public.',
      'The left page is your bond register: bond sealed, paid to suppliers, still outstanding, last serial accepted, state of the book.',
      'To grow the bond later, press ‘add a coin to the bond’ and approve. Everything suppliers can be paid grows with it.',
    ],
  },
  {
    number: '3',
    title: 'The merchant: writing a note of hand',
    intro: 'Do this once per supplier you owe.',
    steps: [
      'Press ‘Seal a note of hand’.',
      'Choose who it is for and type the sum.',
      'Read the note the page prints: serial, sum, running total, and the digest your wallet is about to sign.',
      'Press ‘Seal the note with wax’. Your wallet asks you to sign a typed message, not a transaction. It costs no gas and sends nothing.',
      'Approve. The note appears in the book with its serial stamped in the margin, marked UNPAID.',
      'Send the note to whoever is owed it - press ‘Copy the note’ on the slip and it travels as a short block of text over WhatsApp or anything else. That is the payment: a promise they can prove came from you.',
    ],
    aside:
      'A serial once used is spent. The contract only accepts a serial higher than the last it saw, so suppliers should present their notes promptly.',
  },
  {
    number: '4',
    title: 'The supplier: taking money out',
    intro: 'Do this whenever you want to be paid.',
    steps: [
      'Open the page from your own wallet and press ‘Connect a wallet’, the same steps as above.',
      'Take the note in: press ‘take in a note’ at the top of the right page and paste the line the merchant sent you. It opens as a slip showing the sum, the promise, the digest and the signature.',
      'Press ‘Present at the counter’ and approve the transaction. Behind it: the contract checks the signature is really the merchant’s, that this serial is higher than any it has accepted, and that the running total does not exceed the bond. It then pays the note’s sum straight into your wallet. The sender pays gas, so you need a little test AVAX - or anyone can send it for you.',
      'The book stamps PAID in the margin and counts the coin out. ‘Paid to suppliers’ rises and ‘still outstanding’ falls.',
    ],
  },
  {
    number: '5',
    title: 'If the merchant cheats',
    intro:
      'The one trick available to a cheating merchant is signing two different notes with the same serial, one for each of two suppliers. Only one can be redeemed, so one of them is locked out. Anyone can prove it, because the proof is the two signed notes themselves.',
    steps: [
      'Press ‘Brand the cheat’, which appears the moment two bodies on one serial exist.',
      'The book lays both notes over each other: same number, different bodies.',
      'Press the seal to brand it. Behind it: the contract checks both signatures are the merchant’s, that the serials match and the bodies differ, then strikes the whole bond - a finder’s fee to whoever proved it, both suppliers made whole, and the merchant gets nothing back.',
    ],
  },
  {
    number: '6',
    title: 'Closing the book',
    intro: 'Only the merchant can do this.',
    steps: [
      'Press ‘Ask to close the book’ and approve. A grace window starts, shown as a candle burning down. Suppliers can still present notes while it burns; that is what stops a merchant shutting the book on someone mid-queue.',
      'When the candle is out, press ‘Collect the remainder’ and approve. The contract returns the bond minus everything already paid out, and the book is settled for good.',
    ],
  },
];

const RIGHTS = [
  ['Seal the bond, add to it', 'yes', 'no', 'no'],
  ['Write a note', 'yes', 'no', 'no'],
  ['Present a note and get paid', 'no', 'yes', "yes, on the supplier's behalf"],
  ['Prove a double-signed note', 'no', 'yes', 'yes'],
  ['Ask to close, collect the remainder', 'yes', 'no', 'no'],
];

const PARTS = [
  [
    'The Bond Register (left page)',
    'the money side - bond sealed, paid to suppliers, still outstanding, last serial accepted, state of the book.',
  ],
  [
    'The Notes of Hand (right page)',
    'the promises - one line per note with serial, bearer, sum, running total and its state (UNPAID, PAID, REFUSED, CONFLICTED).',
  ],
  [
    'The counter (bottom)',
    'every action, each button dimmed until the book allows it with the reason written beneath it.',
  ],
  [
    'The house notice (top right)',
    'the contract address and the network, so anyone can read the bond for themselves.',
  ],
  [
    'Walk the book (top left)',
    'plays all five behaviours in order, which is what to press when someone asks what this does.',
  ],
];

export default function HowItWorksApp() {
  return (
    <div className="bank how-it-works">
      <Hall brand={false} />

      <main className="hiw-page">
        <header className="hiw-top">
          <Link className="hiw-mark" to="/">
            <span className="hiw-mark__crest">
              <Crest />
            </span>
            <span className="hiw-mark__word">TabProof</span>
          </Link>
          <Link className="hiw-back" to="/">
            Back to the front door
          </Link>
        </header>

        <article className="hiw-sheet">
          <p className="hiw-kicker">The book, in the order you use it</p>
          <h1 className="hiw-title">How it works</h1>

          <section className="hiw-section" aria-labelledby="hiw-start">
            <h2 className="hiw-heading" id="hiw-start">
              Before you start
            </h2>
            <p>
              You need a wallet (MetaMask or any wallet that supports Avalanche Fuji) and a little
              test AVAX for gas. Nothing here involves real money. Two people use the same page from
              two different wallets: the merchant who needs credit, and the supplier who accepts his
              promises. One wallet can be both.
            </p>
          </section>

          {SECTIONS.map((section) => (
            <section className="hiw-section" key={section.number} aria-labelledby={`hiw-${section.number}`}>
              <h2 className="hiw-heading" id={`hiw-${section.number}`}>
                <span className="hiw-number" aria-hidden="true">
                  {section.number}
                </span>
                {section.title}
              </h2>
              {section.intro ? <p>{section.intro}</p> : null}
              <ol className="hiw-steps">
                {section.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
              {section.aside ? <p className="hiw-aside">{section.aside}</p> : null}
            </section>
          ))}

          <section className="hiw-section" aria-labelledby="hiw-who">
            <h2 className="hiw-heading" id="hiw-who">
              <span className="hiw-number" aria-hidden="true">
                7
              </span>
              Who can do what
            </h2>
            <div className="hiw-table-wrap">
              <table className="hiw-table">
                <thead>
                  <tr>
                    <th scope="col">Action</th>
                    <th scope="col">Merchant</th>
                    <th scope="col">Supplier</th>
                    <th scope="col">Anyone</th>
                  </tr>
                </thead>
                <tbody>
                  {RIGHTS.map(([action, merchant, supplier, anyone]) => (
                    <tr key={action}>
                      <th scope="row" data-label="Action">
                        {action}
                      </th>
                      <td data-label="Merchant">{merchant}</td>
                      <td data-label="Supplier">{supplier}</td>
                      <td data-label="Anyone">{anyone}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="hiw-section" aria-labelledby="hiw-parts">
            <h2 className="hiw-heading" id="hiw-parts">
              <span className="hiw-number" aria-hidden="true">
                8
              </span>
              What each part of the page means
            </h2>
            <ul className="hiw-parts">
              {PARTS.map(([name, meaning]) => (
                <li key={name}>
                  <span className="hiw-parts__name">{name}:</span> {meaning}
                </li>
              ))}
            </ul>
          </section>
        </article>

        <footer className="hiw-foot">
          <Rule wide />
          <p>Testnet funds only. No real money and no personal data.</p>
          <Link className="hiw-back" to="/">
            Back to the front door
          </Link>
        </footer>
      </main>
    </div>
  );
}
