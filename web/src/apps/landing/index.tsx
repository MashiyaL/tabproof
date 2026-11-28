/**
 * The landing page: the product's front door.
 *
 * No ledger, no balance, no "nothing yet". It says what TabProof is, and gives
 * the visitor two ways in: connect a wallet (and meet the network this build
 * runs on), or deliberately enter the demonstration that runs in this browser.
 */

import { Link, useNavigate } from 'react-router-dom';

import { Hall } from '../bank/hall';
import { Crest, Rule } from '../bank/ornaments';
import { chainInfo, runtimeConfig } from '../../lib/chain';
import {
  connectWallet,
  disconnectWallet,
  setEntryMode,
  switchWalletNetwork,
  useWallet,
  type WalletState,
} from '../../lib/wallet';
import { shortAddress } from '../../lib/format';
import '../bank/bank.css';
import './landing.css';

const PROOF = [
  {
    mark: 'I',
    title: 'The bond is public',
    body: 'A trader locks the bond at a contract address. Any supplier can read the tab, every serial and every payout without asking the house.',
  },
  {
    mark: 'II',
    title: 'A voucher costs the trader nothing',
    body: 'Promises are signed off chain, so writing one touches no network and pays no gas. Only redeeming it spends the bond.',
  },
  {
    mark: 'III',
    title: 'A serial signed twice costs the cheat the bond',
    body: 'Two different vouchers carrying the same number are proof. The bond is struck and split between the bearers, with no court and no clerk.',
  },
];

export default function LandingApp() {
  const wallet = useWallet();
  const navigate = useNavigate();
  const config = runtimeConfig();
  const target = wallet.target;
  const connecting = wallet.status === 'connecting';

  async function connect() {
    const result = await connectWallet();
    if (result === 'connected' && runtimeConfig().contractAddress) enterLive();
  }

  function enterLive() {
    setEntryMode('live');
    navigate('/book');
  }

  return (
    <div className="bank landing">
      <Hall brand={false} />

      <main className="ld-page">
        <header className="ld-top">
          <span className="ld-mark">
            <span className="ld-mark__crest">
              <Crest />
            </span>
            <span className="ld-mark__word">TabProof</span>
          </span>
          <span className="ld-top__net">
            <span className="ld-dot" aria-hidden="true" />
            {target.name}
          </span>
        </header>

        <section className="ld-hero" aria-labelledby="ld-title">
          <p className="ld-kicker">Bonded tabs &amp; signed promises</p>
          <h1 id="ld-title" className="ld-title">
            A trader&rsquo;s promise becomes payable because it is backed by a bond anyone can check.
          </h1>
          <p className="ld-lede">
            TabProof is a public ledger for informal trade: one bond at a contract address, promises
            signed off chain, and a supplier who can be paid without trusting the house.
          </p>

          <div className="ld-actions">
            {wallet.status === 'idle' || connecting ? (
              <>
                <button
                  type="button"
                  className="ld-action ld-action--primary"
                  onClick={() => void connect()}
                  disabled={connecting}
                  data-testid="connect-wallet"
                >
                  <span className="ld-action__label">{connecting ? 'Waiting for your wallet' : 'Connect a wallet'}</span>
                  <span className="ld-action__hint">
                    {connecting ? 'confirm the connection in your wallet' : 'your wallet asks; no key touches this page'}
                  </span>
                </button>
                <div className="ld-secondary">
                  <EnterDemo quiet={false} />
                  <span className="ld-secondary__note">
                    Runs entirely in this browser. No wallet, no network.
                  </span>
                </div>
              </>
            ) : null}

            {wallet.status === 'connected' && wallet.account ? (
              <ConnectedPanel wallet={wallet} hasContract={Boolean(config.contractAddress)} onEnter={enterLive} />
            ) : null}

            {wallet.status === 'wrong-network' && wallet.account ? (
              <WrongNetworkPanel wallet={wallet} onEnter={enterLive} />
            ) : null}
          </div>

          {wallet.error && wallet.status === 'idle' ? (
            <p className="ld-note ld-note--error" role="alert" data-testid="wallet-error">
              {wallet.error}
            </p>
          ) : null}

          {wallet.status === 'connected' && !config.contractAddress ? (
            <div className="ld-note ld-note--house" data-testid="not-open">
              <p className="ld-note__title">The house is not yet open on {target.name}.</p>
              <p>
                This build has no TabProof contract on this network yet; the deployment is made on the
                event day. Until then the demonstration runs the same rules, the same signatures and
                the same slashing inside this browser.
              </p>
              <EnterDemo quiet />
            </div>
          ) : null}

        </section>

        <section className="ld-proof" aria-label="What the contract does">
          {PROOF.map((point) => (
            <article key={point.mark} className="ld-fact">
              <span className="ld-fact__mark" aria-hidden="true">
                {point.mark}
              </span>
              <h2 className="ld-fact__title">{point.title}</h2>
              <p className="ld-fact__body">{point.body}</p>
            </article>
          ))}
        </section>

        <section className="ld-network" aria-label="The network">
          <div className="ld-network__head">
            <span className="ld-smallcaps">Built for</span>
            <span className="ld-network__name">{target.name}</span>
          </div>
          <p className="ld-network__why">
            A public chain is the right ledger here: the bond, the serials and every payout stand at
            one address that anybody can read. No supplier has to take the house&rsquo;s word for it.
          </p>
        </section>

        <footer className="ld-foot">
          <Rule wide />
          <div className="ld-foot__row">
            <Link className="ld-foot__link" to="/how-it-works" data-testid="how-it-works">
              How it works
            </Link>
            <span className="ld-foot__sep" aria-hidden="true">
              ·
            </span>
            <span className="ld-foot__note">testnet funds only, no real money and no personal data</span>
          </div>
          <p>A prototype for the Avalanche Uncharted hackathon.</p>
        </footer>
      </main>
    </div>
  );
}

function ConnectedPanel({
  wallet,
  hasContract,
  onEnter,
}: {
  wallet: WalletState;
  hasContract: boolean;
  onEnter: () => void;
}) {
  return (
    <div className="ld-session" data-testid="wallet-connected">
      <div className="ld-cartouche">
        <span className="ld-smallcaps">The wallet at this counter</span>
        <span className="ld-cartouche__addr" title={wallet.account ?? undefined}>
          {shortAddress(wallet.account, 8, 6)}
        </span>
        <span className="ld-cartouche__net">{wallet.target.name}</span>
      </div>
      <div className="ld-session__body">
        <p className="ld-session__line">
          {hasContract
            ? `Connected and on ${wallet.target.name}. The book opens on the live contract.`
            : `Connected and on ${wallet.target.name}. The house is not open here yet.`}
        </p>
        <div className="ld-session__actions">
          {hasContract ? (
            <>
              <button type="button" className="ld-action ld-action--primary" onClick={onEnter} data-testid="enter-book">
                <span className="ld-action__label">Enter the book</span>
                <span className="ld-action__hint">the live contract on {wallet.target.shortName}</span>
              </button>
              <EnterDemo quiet />
            </>
          ) : null}
          <button
            type="button"
            className="ld-action ld-action--quiet ld-action--inline"
            onClick={() => void disconnectWallet()}
            data-testid="disconnect-wallet"
          >
            Disconnect the wallet
          </button>
        </div>
      </div>
    </div>
  );
}

/** The second door, kept reachable from every state of the first one. */
function EnterDemo({ quiet }: { quiet: boolean }) {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      className={`ld-action ld-action--quiet${quiet ? ' ld-action--inline' : ''}`}
      onClick={() => {
        setEntryMode('demo');
        navigate('/book');
      }}
      data-testid="enter-demo"
    >
      Enter the demonstration
    </button>
  );
}

function WrongNetworkPanel({ wallet, onEnter }: { wallet: WalletState; onEnter: () => void }) {
  return (
    <div className="ld-session ld-session--wrong" data-testid="wrong-network">
      <div className="ld-cartouche">
        <span className="ld-smallcaps">The wallet at this counter</span>
        <span className="ld-cartouche__addr" title={wallet.account ?? undefined}>
          {shortAddress(wallet.account, 8, 6)}
        </span>
        <span className="ld-cartouche__net">
          {wallet.chainId === null ? 'an unknown network' : chainInfo(wallet.chainId).name}
        </span>
      </div>
      <div className="ld-session__body">
        <p className="ld-session__line ld-session__line--wrong">
          {wallet.error ?? `TabProof runs on ${wallet.target.name}.`}
        </p>
        <div className="ld-session__actions">
          <button
            type="button"
            className="ld-action ld-action--primary"
            onClick={() => {
              void switchWalletNetwork().then((result) => {
                if (result === 'connected' && runtimeConfig().contractAddress) onEnter();
              });
            }}
            data-testid="switch-network"
          >
            <span className="ld-action__label">Switch to {wallet.target.name}</span>
            <span className="ld-action__hint">your wallet will ask to change network</span>
          </button>
          <EnterDemo quiet />
          <button
            type="button"
            className="ld-action ld-action--quiet ld-action--inline"
            onClick={() => void disconnectWallet()}
            data-testid="disconnect-wallet"
          >
            Disconnect the wallet
          </button>
        </div>
      </div>
    </div>
  );
}
