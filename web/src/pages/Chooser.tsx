import { useMemo } from 'react';
import { Link } from 'react-router-dom';

import { detectLedgerMode, runtimeConfig, useWalletChainId } from '../lib/chain';
import { DEMO_CONTRACT_ADDRESS } from '../lib/demoConfig';

const APPS = [
  {
    to: '/aurora',
    slug: 'aurora',
    index: '01',
    name: 'Aurora',
    badge: '/aurora',
    tagline:
      'The calm, ledger-first view. Every voucher, every payout and the close window in one place, with nothing hidden.',
    note: 'Front end',
  },
  {
    to: '/crimson',
    slug: 'crimson',
    index: '02',
    name: 'Crimson',
    badge: '/crimson',
    tagline:
      'The trader’s side, with teeth. A bolder read on bonds, slashing and what cheating actually costs.',
    note: 'Front end',
  },
] as const;

export default function Chooser() {
  const walletChain = useWalletChainId();
  const config = useMemo(() => runtimeConfig(), [walletChain]);
  const mode = useMemo(() => detectLedgerMode(), [walletChain]);
  const contract = config.contractAddress ?? DEMO_CONTRACT_ADDRESS;
  const explorerUrl = config.chain.explorerUrl ? `${config.chain.explorerUrl}/address/${contract}` : null;

  return (
    <main className="chooser">
      <header className="chooser__top">
        <div className="brand">
          <span className="brand__mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round">
              <path d="M6.5 3.5h11v17l-2.75-1.8L12 20.5l-2.75-1.8L6.5 20.5z" />
              <path d="M9.5 8.5h5M9.5 12h5" />
            </svg>
          </span>
          <span className="brand__name">TabProof</span>
          <span className="brand__tag">Bonded tabs on Avalanche</span>
        </div>
        <span className={`mode-pill${mode === 'demo' ? ' mode-pill--demo' : ''}`}>
          <span className="mode-pill__dot" aria-hidden="true" />
          <span className="mode-pill__long">{mode === 'demo' ? 'Demo ledger - no wallet needed' : 'Live chain'}</span>
          <span className="mode-pill__short">{mode === 'demo' ? 'Demo ledger' : 'Live chain'}</span>
        </span>
      </header>

      <section className="chooser__intro">
        <p className="eyebrow">Track 5 · bonded tabs</p>
        <h1 className="chooser__title">
          Two views of one <em>bonded tab</em>.
        </h1>
        <p className="chooser__deck">
          A trader locks a bond once, then pays suppliers with free off-chain vouchers. Choose the screen you want
          to walk through.
        </p>
      </section>

      <section className="app-grid" aria-label="Front ends">
        {APPS.map((app) => (
          <Link key={app.to} to={app.to} className={`app-card app-card--${app.slug}`}>
            <div className="app-card__top">
              <span className="app-card__index">{app.index}</span>
              <span className="app-card__badge">{app.badge}</span>
            </div>
            <div className="app-card__body">
              <h2 className="app-card__name">{app.name}</h2>
              <p className="app-card__tagline">{app.tagline}</p>
            </div>
            <div className="app-card__footer">
              <span className="app-card__cta">
                <span>Open {app.name}</span>
                <span className="app-card__arrow" aria-hidden="true">
                  →
                </span>
              </span>
              <span className="app-card__note">{app.note}</span>
            </div>
          </Link>
        ))}
      </section>

      <section className="chooser__meta" aria-label="Deployment">
        <div className="meta-cell">
          <span className="meta-cell__label">Ledger</span>
          <span className="meta-cell__value">{mode === 'demo' ? 'In-browser demo' : 'Live contract'}</span>
          <span className="meta-cell__sub">
            {mode === 'demo' ? 'Real signatures over a burner key' : 'Reads and writes through your wallet'}
          </span>
        </div>
        <div className="meta-cell">
          <span className="meta-cell__label">Chain</span>
          <span className="meta-cell__value">{config.chain.name}</span>
          <span className="meta-cell__sub">Chain ID {config.chainId}</span>
        </div>
        <div className="meta-cell">
          <span className="meta-cell__label">Contract</span>
          <span className="meta-cell__value" title={contract}>
            {explorerUrl ? (
              <a href={explorerUrl} target="_blank" rel="noreferrer">
                {contract}
              </a>
            ) : (
              contract
            )}
          </span>
          <span className="meta-cell__sub">
            {config.source === 'env'
              ? 'Set by VITE_CONTRACT_ADDRESS'
              : config.source === 'deployments'
                ? 'Committed deployment record'
                : 'In-browser demo ledger'}
          </span>
        </div>
      </section>

      <footer className="chooser__foot">
        <span>
          <strong>Avalanche Uncharted</strong> · Johannesburg · prototype, test funds only
        </span>
        <span>Vouchers are signed off chain, so paying a supplier costs the trader nothing.</span>
      </footer>
    </main>
  );
}
