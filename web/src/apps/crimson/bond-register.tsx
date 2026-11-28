import { DEMO_OPENING_BOND } from '../../lib/demoConfig';
import { formatTime, shortAddress } from '../../lib/format';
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
  const leftOver = secondsLeft(snapshot, mode, now);
  const grace = closeGrace(mode);
  const lastEvent = snapshot.events[snapshot.events.length - 1] ?? null;
  const disturbed = Boolean(snapshot.equivocation) || snapshot.slashed;
  // The register carries the state of the book, so the mark may not run ahead
  // of it: two bodies make the book DISPUTED, and only the press strikes it.
  const mark = state === 'struck' ? 'struck' : state === 'disputed' ? 'disputed' : null;

  return (
    <div className={`cr-register${disturbed ? ' is-disturbed' : ''}`}>
      <header className="cr-page-head">
        <p className="cr-page-head__house">
          <Crest />
          <span>the house copy</span>
        </p>
        <h2 className="cr-page-head__title">The Bond Register</h2>
        <Rule />
      </header>

      {!opened ? (
        <div className="cr-invitation">
          <figure className="cr-invitation__plate">
            <img src="/media/crimson/chest.webp" alt="" draggable={false} />
            <figcaption>the strongbox, waiting</figcaption>
          </figure>
          <p className="cr-invitation__clerk">The book is closed</p>
          <p className="cr-invitation__copy">
            Good evening. No bond stands in your name tonight. Seal five AVAX with the house and this
            page will carry you; the counter will take your notes, and the strongbox will keep what is
            owed.
          </p>
          <p className="cr-invitation__oath">
            A bond of {money(DEMO_OPENING_BOND)} AVAX is asked. The house does not lend; it holds.
          </p>
        </div>
      ) : (
        <>
          <div className={`cr-merchant${disturbed ? ' is-struck' : ''}`}>
            <span className="cr-merchant__portrait">
              <img src="/media/crimson/trader.webp" alt="" draggable={false} />
            </span>
            <div className="cr-merchant__who">
              <p className="cr-smallcaps">The merchant</p>
              <p className="cr-merchant__address" title={snapshot.trader ?? undefined}>
                {shortAddress(snapshot.trader, 8, 6)}
              </p>
              <p className="cr-merchant__style">bound under this roof</p>
            </div>
            <Wax size={84} className="cr-merchant__seal" />
          </div>

          {mark ? (
            <span
              className={`cr-struck-stamp cr-struck-stamp--${mark}`}
              aria-hidden="true"
              data-testid="register-mark"
            >
              {mark}
            </span>
          ) : null}

          <dl className="cr-tally">
            <div className="cr-tally__row">
              <dt>Bond sealed</dt>
              <dd>
                {money(snapshot.bond)} <span>AVAX</span>
              </dd>
            </div>
            <div className="cr-tally__row">
              <dt>Paid to suppliers</dt>
              <dd>
                {money(snapshot.paidOut)} <span>AVAX</span>
              </dd>
            </div>
            <div className="cr-tally__row cr-tally__row--weight">
              <dt>Still outstanding</dt>
              <dd>
                {money(left)} <span>AVAX</span>
              </dd>
            </div>
            {snapshot.settled ? (
              <div className="cr-tally__row">
                <dt>Remainder returned</dt>
                <dd>
                  {money(returned)} <span>AVAX</span>
                </dd>
              </div>
            ) : null}
            <div className="cr-tally__row">
              <dt>Last serial accepted</dt>
              <dd className="cr-tally__serial">
                {snapshot.lastNumber ? serialText(snapshot.lastNumber) : '-'}
              </dd>
            </div>
            <div className="cr-tally__row">
              <dt>State of the book</dt>
              <dd>
                <span className={`cr-state cr-state--${state}`} data-testid="register-state">
                  {STATE_LABEL[state]}
                </span>
              </dd>
            </div>
          </dl>

          {state === 'open' ? (
            <p className="cr-register__aside">
              <button
                type="button"
                className="cr-margin-link"
                onClick={onTopUp}
                disabled={pending}
                data-testid="top-up"
              >
                add a coin to the bond
              </button>
              <span className="cr-register__aside-note">one AVAX, counted at the counter</span>
            </p>
          ) : null}

          {state === 'closing' && leftOver !== null ? (
            <section className="cr-window" aria-label="The closing window">
              <Candle remaining={leftOver} total={grace} />
              <div className="cr-window__words">
                <p className="cr-smallcaps">The grace window</p>
                <p className="cr-window__count" data-testid="candle-phrase">
                  {countdownPhrase(leftOver)}
                </p>
                <p className="cr-window__why">
                  {leftOver > 0
                    ? 'The remainder is sealed shut until the candle is out.'
                    : 'The clasp is unlocked: the remainder may be collected at the counter.'}
                </p>
              </div>
            </section>
          ) : null}

          {state === 'settled' ? (
            <section className="cr-closed" aria-label="The settled book">
              <Wax size={64} className="cr-closed__seal" />
              <div>
                <p className="cr-smallcaps">Counted back across the counter</p>
                <p className="cr-closed__words">
                  The book is closed. {money(returned)} AVAX of the bond was returned to the merchant,
                  and no note remains to be paid.
                </p>
              </div>
            </section>
          ) : null}

          {state === 'struck' ? (
            <section className="cr-closed cr-closed--struck" aria-label="The struck bond">
              <Wax size={64} className="cr-closed__seal" dimmed />
              <div>
                <p className="cr-smallcaps">The bond is struck</p>
                <p className="cr-closed__words">
                  Two notes, one number. The merchant&rsquo;s share is nothing; the bond is spent and
                  the book remembers it.
                </p>
              </div>
            </section>
          ) : null}
        </>
      )}

      <footer className="cr-daybook">
        <p className="cr-smallcaps">From the day book</p>
        <p>
          {lastEvent ? `${formatTime(lastEvent.at)} · ${dayBookLine(lastEvent)}` : dayBookLine(null)}
        </p>
      </footer>
    </div>
  );
}
