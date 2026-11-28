import { useLayoutEffect, useRef } from 'react';

import type { LedgerSnapshot } from '../../lib/types';
import { Padlock } from './ornaments';
import {
  closeGrace,
  countdownPhrase,
  durationPhrase,
  isLive,
  lastUnpaid,
  serialText,
  supplierName,
  type HouseState,
  type LedgerMode,
} from './utils';

interface Props {
  snapshot: LedgerSnapshot;
  mode: LedgerMode;
  state: HouseState;
  pending: boolean;
  remaining: number | null;
  onOpenBond: () => void;
  onSealNote: () => void;
  onPresentLast: () => void;
  onRequestClose: () => void;
  onWithdraw: () => void;
  onReset: () => void;
  onBrand: () => void;
}

/** The brass counter under the book: four plates, one of them sealed by a candle. */
export function Counter({
  snapshot,
  mode,
  state,
  pending,
  remaining,
  onOpenBond,
  onSealNote,
  onPresentLast,
  onRequestClose,
  onWithdraw,
  onReset,
  onBrand,
}: Props) {
  // The bar is fixed over the page on a phone, so the page has to reserve
  // exactly as much room as it actually takes: the ledge grows when a notice
  // wraps and the safe-area inset only exists on a real handset.
  const barRef = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const measure = () => {
      const height = Math.ceil(bar.getBoundingClientRect().height);
      document.documentElement.style.setProperty('--bk-counter-height', `${height}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty('--bk-counter-height');
    };
  }, []);

  const live = isLive(snapshot);
  const last = lastUnpaid(snapshot.vouchers);
  const closing = snapshot.closeRequestedAt !== 0;
  const candleOut = remaining !== null && remaining <= 0;
  const canCollect = live && closing && candleOut;
  const reported = snapshot.equivocation?.reported ?? false;
  const disputed = Boolean(snapshot.equivocation);

  const primary = (() => {
    if (!snapshot.tabId) {
      return {
        label: 'Seal the bond',
        // The bond is the trader's own sum now, so the plate names it rather
        // than promising five AVAX the walk only spends in the demonstration.
        sub: mode === 'demo' ? 'five AVAX against your notes' : 'a sum you name, held in the strongbox',
        action: onOpenBond,
        testId: 'open-bond',
        blood: false,
      };
    }
    if (snapshot.equivocation && !snapshot.equivocation.reported) {
      return {
        label: 'Brand the cheat',
        sub: 'strike the bond and split it',
        action: onBrand,
        testId: 'brand-cheat',
        blood: true,
      };
    }
    if (snapshot.slashed || snapshot.settled || snapshot.equivocation) {
      return {
        label: 'Begin a fresh book',
        sub: 'a clean page for a new merchant',
        action: onReset,
        testId: 'reset-book',
        blood: false,
      };
    }
    return {
      label: 'Seal a note of hand',
      sub: 'write a promise against the bond',
      action: onSealNote,
      testId: 'seal-note',
      blood: false,
    };
  })();

  // A note may be presented from any wallet: the tab comes from the note, so a
  // bearer who does not hold the tab open can still be paid at this counter.
  const presentSub = last
    ? `${serialText(last.voucher.number)} · ${supplierName(last.voucher.supplier)}`
    : 'no note waits at the counter';

  const closeSub = !live
    ? 'nothing stands open'
    : closing
      ? 'the window is already open'
      : `a ${durationPhrase(closeGrace(snapshot))} grace for suppliers`;

  const collectSub = snapshot.settled
    ? 'the remainder was returned'
    : snapshot.slashed
      ? 'the bond was struck'
      : disputed
        ? 'the book is under the seal'
        : !live
          ? 'the book is shut'
          : !closing
            ? 'ask to close the book first'
            : candleOut
              ? 'the candle is out'
              : 'sealed until the candle is out';

  return (
    <>
    <section className="bk-counter" aria-label="The counter" ref={barRef}>
      <div className="bk-counter__ledge">
        {closing && !candleOut && remaining !== null ? (
          <p className="bk-counter__notice" data-testid="counter-notice">
            <Padlock /> The remainder is sealed until the candle is out: {countdownPhrase(remaining).toLowerCase()}
          </p>
        ) : null}
        {disputed && !reported ? (
          <p className="bk-counter__notice bk-counter__notice--blood">
            Two notes, one number. The bond can only be struck now.
          </p>
        ) : null}
        {snapshot.settled ? (
          <p className="bk-counter__notice">The remainder was counted back. Nothing stands against the bond.</p>
        ) : null}
        {!snapshot.tabId ? (
          <p className="bk-counter__notice">The counter is open. Seal a bond to begin.</p>
        ) : null}
      </div>

      <div className="bk-counter__plates">
        <button
          type="button"
          className={`bk-plate bk-plate--primary${primary.blood ? ' bk-plate--blood' : ''}`}
          onClick={primary.action}
          disabled={pending}
          data-testid={primary.testId}
        >
          <span className="bk-plate__label">{primary.label}</span>
          <span className="bk-plate__sub">{primary.sub}</span>
        </button>

        <button
          type="button"
          className="bk-plate"
          onClick={onPresentLast}
          disabled={pending || !last || disputed}
          data-testid="present-last"
        >
          <span className="bk-plate__label">Present at the counter</span>
          <span className="bk-plate__sub">{presentSub}</span>
        </button>

        <button
          type="button"
          className="bk-plate"
          onClick={onRequestClose}
          disabled={pending || !live || closing}
          data-testid="request-close"
        >
          <span className="bk-plate__label">Ask to close the book</span>
          <span className="bk-plate__sub">{closeSub}</span>
        </button>

        <button
          type="button"
          className={`bk-plate bk-plate--sealed${candleOut && live && closing ? ' is-open' : ''}`}
          onClick={onWithdraw}
          disabled={pending || !canCollect}
          data-testid="withdraw"
          aria-describedby="bk-collect-reason"
        >
          <span className="bk-plate__label">
            {!canCollect && !snapshot.settled && !snapshot.slashed ? <Padlock /> : null}
            Collect the remainder
          </span>
          <span className="bk-plate__sub" id="bk-collect-reason">
            {collectSub}
          </span>
        </button>
      </div>

      <span className="bk-sr-only" role="status">
        {pending ? 'The clerk is counting.' : ''}
      </span>
      <span className="bk-sr-only" data-testid="book-state">
        {state}
      </span>
    </section>

    <div className="bk-counter__aside">
      {snapshot.tabId ? (
        <button
          type="button"
          className="bk-margin-link"
          onClick={onReset}
          disabled={pending}
          data-testid="reset-book-small"
        >
          begin a fresh book
        </button>
      ) : null}
      <span className="bk-counter__mode">
        {mode === 'demo' ? 'a demonstration book' : 'the live book'}
      </span>
    </div>
    </>
  );
}
