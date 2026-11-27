import { Link } from 'react-router-dom';

import { formatEth, shortAddress } from '../../lib/format';
import { useLedger } from '../../lib/tabproof';

export default function AuroraApp() {
  const { snapshot, mode, pending, error } = useLedger();
  return (
    <main className="app-shell">
      <nav className="app-shell__nav">
        <Link to="/">TabProof</Link>
        <span>{mode === 'demo' ? 'demo ledger' : 'live chain'}</span>
      </nav>
      <section className="app-shell__body">
        <p className="app-shell__kicker">Aurora</p>
        <h1 className="app-shell__title">Front end pending</h1>
        <p className="app-shell__lede">
          The shell and the signed-voucher ledger are live. This screen gets its design next.
        </p>
        <div className="app-shell__panel">
          <p className="app-shell__numbers">
            tab {snapshot.tabId ?? 'none yet'} · trader {shortAddress(snapshot.trader)} · bond{' '}
            {formatEth(snapshot.bond)} · paid out {formatEth(snapshot.paidOut)} · last serial{' '}
            {snapshot.lastNumber} · running total {formatEth(snapshot.lastRunningTotal)} · vouchers{' '}
            {snapshot.vouchers.length}
          </p>
          {pending ? <p className="app-shell__pending">working...</p> : null}
          {error ? <p className="app-shell__error">{error}</p> : null}
        </div>
      </section>
    </main>
  );
}
