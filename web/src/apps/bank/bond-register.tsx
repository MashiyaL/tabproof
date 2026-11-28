import { DEMO_OPENING_BOND } from '../../lib/demoConfig';
import { formatTime, shortAddress } from '../../lib/format';
import { MIN_BOND } from '../../lib/funds';
import type { LedgerSnapshot } from '../../lib/types';
import { Candle } from './candle';
import { Crest, Rule, Wax } from './ornaments';
import {
  STATE_LABEL,
  closeGrace,
  countdownPhrase,
  dayBookLine,
  houseState,
  money,
  outstanding,
  returnedToMerchant,
  secondsLeft,
  serialText,
  type LedgerMode,
} from './utils';

interface Props {
  snapshot: LedgerSnapshot;
  mode: LedgerMode;
  now: number;
  pending: boolean;
  onTopUp: () => void;
}

/** The left page: the merchant, the bond, the state of the book. */
export function BondRegister({ snapshot, mode, now, pending, onTopUp }: Props) {
  const state = houseState(snapshot);
  const opened = Boolean(snapshot.tabId);
  const left = outstanding(snapshot);
  const returned = returnedToMerchant(snapshot);
  const leftOver = secondsLeft(snapshot, now);
  const grace = closeGrace(snapshot);
  const lastEvent = snapshot.events[snapshot.events.length - 1] ?? null;
  const disturbed = Boolean(snapshot.equivocation) || snapshot.slashed;
  // The register carries the state of the book, so the mark may not run ahead
  // of it: two bodies make the book DISPUTED, and only the press strikes it.
  const mark = state === 'struck' ? 'struck' : state === 'disputed' ? 'disputed' : null;

  return (
    <div className={`bk-register${disturbed ? ' is-disturbed' : ''}`}>
      <header className="bk-page-head">
        <p className="bk-page-head__house">
          <Crest />
          <span>the house copy</span>
        </p>
        <h2 className="bk-page-head__title">The Bond Register</h2>
        <Rule />
      </header>

      {!opened ? (
        <div className="bk-invitation">
          <figure className="bk-invitation__plate">
            <img src="/media/hall/chest.webp" alt="" draggable={false} />
            <figcaption>the strongbox, waiting</figcaption>
          </figure>
          <p className="bk-invitation__clerk">The book is closed</p>
          <p className="bk-invitation__copy">
            {mode === 'demo'
              ? 'Good evening. No bond stands in your name tonight. Seal five AVAX with the house and this page will carry you; the counter will take your notes, and the strongbox will keep what is owed.'
              : 'Good evening. No bond stands in your name tonight. Seal a bond with the house and this page will carry you; the counter will take your notes, and the strongbox will keep what is owed.'}
          </p>
          <p className="bk-invitation__oath">
            {mode === 'demo'
              ? `A bond of ${money(DEMO_OPENING_BOND)} AVAX is asked. The house does not lend; it holds.`
              : `The contract asks at least ${money(MIN_BOND)} AVAX. The house does not lend; it holds.`}
          </p>
        </div>
      ) : (
        <>
          <div className={`bk-merchant${disturbed ? ' is-struck' : ''}`}>
            <span className="bk-merchant__portrait">
              <img src="/media/hall/trader.webp" alt="" draggable={false} />
            </span>
            <div className="bk-merchant__who">
              <p className="bk-smallcaps">The merchant</p>
              <p className="bk-merchant__address" title={snapshot.trader ?? undefined}>
                {shortAddress(snapshot.trader, 8, 6)}
              </p>
              <p className="bk-merchant__style">bound under this roof</p>
            </div>
            <Wax size={84} className="bk-merchant__seal" />
          </div>

          {mark ? (
            <span
              className={`bk-struck-stamp bk-struck-stamp--${mark}`}
              aria-hidden="true"
              data-testid="register-mark"
            >
              {mark}
            </span>
          ) : null}

          <dl className="bk-tally">
            <div className="bk-tally__row">
              <dt>Bond sealed</dt>
              <dd>
                {money(snapshot.bond)} <span>AVAX</span>
              </dd>
            </div>
            <div className="bk-tally__row">
              <dt>Paid to suppliers</dt>
              <dd>
                {money(snapshot.paidOut)} <span>AVAX</span>
              </dd>
            </div>
            <div className="bk-tally__row bk-tally__row--weight">
              <dt>Still outstanding</dt>
              <dd>
                {money(left)} <span>AVAX</span>
              </dd>
            </div>
            {snapshot.settled ? (
              <div className="bk-tally__row">
                <dt>Remainder returned</dt>
                <dd>
                  {money(returned)} <span>AVAX</span>
                </dd>
              </div>
            ) : null}
            <div className="bk-tally__row">
              <dt>Last serial accepted</dt>
              <dd className="bk-tally__serial">
                {snapshot.lastNumber ? serialText(snapshot.lastNumber) : '-'}
              </dd>
            </div>
            <div className="bk-tally__row">
              <dt>State of the book</dt>
              <dd>
                <span className={`bk-state bk-state--${state}`} data-testid="register-state">
                  {STATE_LABEL[state]}
                </span>
              </dd>
            </div>
          </dl>

          {state === 'open' ? (
            <p className="bk-register__aside">
              <button
                type="button"
                className="bk-margin-link"
                onClick={onTopUp}
                disabled={pending}
                data-testid="top-up"
              >
                add a coin to the bond
              </button>
              <span className="bk-register__aside-note">
                {mode === 'demo' ? 'one AVAX, counted at the counter' : 'any sum, counted at the counter'}
              </span>
            </p>
          ) : null}

          {state === 'closing' && leftOver !== null ? (
            <section className="bk-window" aria-label="The closing window">
              <Candle remaining={leftOver} total={grace} />
              <div className="bk-window__words">
                <p className="bk-smallcaps">The grace window</p>
                <p className="bk-window__count" data-testid="candle-phrase">
                  {countdownPhrase(leftOver)}
                </p>
                <p className="bk-window__why">
                  {leftOver > 0
                    ? 'The remainder is sealed shut until the candle is out.'
                    : 'The clasp is unlocked: the remainder may be collected at the counter.'}
                </p>
              </div>
            </section>
          ) : null}

          {state === 'settled' ? (
            <section className="bk-closed" aria-label="The settled book">
              <Wax size={64} className="bk-closed__seal" />
              <div>
                <p className="bk-smallcaps">Counted back across the counter</p>
                <p className="bk-closed__words">
                  The book is closed. {money(returned)} AVAX of the bond was returned to the merchant,
                  and no note remains to be paid.
                </p>
              </div>
            </section>
          ) : null}

          {state === 'struck' ? (
            <section className="bk-closed bk-closed--struck" aria-label="The struck bond">
              <Wax size={64} className="bk-closed__seal" dimmed />
              <div>
                <p className="bk-smallcaps">The bond is struck</p>
                <p className="bk-closed__words">
                  Two notes, one number. The merchant&rsquo;s share is nothing; the bond is spent and
                  the book remembers it.
                </p>
              </div>
            </section>
          ) : null}
        </>
      )}

      <footer className="bk-daybook">
        <p className="bk-smallcaps">From the day book</p>
        <p>
          {lastEvent ? `${formatTime(lastEvent.at)} · ${dayBookLine(lastEvent)}` : dayBookLine(null)}
        </p>
      </footer>
    </div>
  );
}
