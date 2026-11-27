import { Link } from 'react-router-dom';

import { formatEth, shortAddress } from '../../lib/format';
import { useLedger } from '../../lib/tabproof';

export default function CrimsonApp() {
  const { snapshot, mode, pending, error } = useLedger();

  return (
    <main className="app-shell app-shell--crimson">
      <nav className="app-shell__nav">
        <Link to="/">TabProof</Link>
        <span>{mode === 'demo' ? 'demo ledger' : 'live chain'}</span>
      </nav>

      <section className="app-shell__body">
        <p className="app-shell__kicker">Crimson</p>
        <h1 className="app-shell__title">Front end pending</h1>
        <p className="app-shell__lede">
          The shell, the ledger and the signed-voucher path are live. This screen gets its design next.
        </p>

        <div className="app-shell__panel">
          <dl className="app-shell__grid">
            <dt>tab</dt>
            <dd>{snapshot.tabId ?? 'no tab yet'}</dd>
            <dt>trader</dt>
            <dd>{shortAddress(snapshot.trader)}</dd>
            <dt>bond</dt>
            <dd>{formatEth(snapshot.bond)}</dd>
            <dt>paid out</dt>
            <dd>{formatEth(snapshot.paidOut)}</dd>
            <dt>last serial</dt>
            <dd>{snapshot.lastNumber}</dd>
            <dt>slashed</dt>
            <dd>{snapshot.slashed ? 'yes' : 'no'}</dd>
            <dt>vouchers</dt>
            <dd>
              {snapshot.vouchers.length}
              {snapshot.equivocation ? ` · equivocation #${snapshot.equivocation.number}` : ''}
            </dd>
          </dl>
          {pending ? <p className="app-shell__pending">working...</p> : null}
          {error ? <p className="app-shell__error">{error}</p> : null}
        </div>
      </section>
    </main>
  );
}
