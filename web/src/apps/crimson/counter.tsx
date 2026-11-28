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
      document.documentElement.style.setProperty('--cr-counter-height', `${height}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty('--cr-counter-height');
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
        sub: 'five AVAX against your notes',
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

  const presentSub = !live
    ? 'the book is shut'
    : last
      ? `${serialText(last.voucher.number)} · ${supplierName(last.voucher.supplier)}`
      : 'no note waits at the counter';

  const closeSub = !live
    ? 'nothing stands open'
    : closing
      ? 'the window is already open'
      : `a ${durationPhrase(closeGrace(mode))} grace for suppliers`;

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
    <section className="cr-counter" aria-label="The counter" ref={barRef}>
      <div className="cr-counter__ledge">
        {closing && !candleOut && remaining !== null ? (
          <p className="cr-counter__notice" data-testid="counter-notice">
            <Padlock /> The remainder is sealed until the candle is out: {countdownPhrase(remaining).toLowerCase()}
          </p>
        ) : null}
        {disputed && !reported ? (
          <p className="cr-counter__notice cr-counter__notice--blood">
            Two notes, one number. The bond can only be struck now.
          </p>
        ) : null}
        {snapshot.settled ? (
          <p className="cr-counter__notice">The remainder was counted back. Nothing stands against the bond.</p>
        ) : null}
        {!snapshot.tabId ? (
          <p className="cr-counter__notice">The counter is open. Seal a bond to begin.</p>
        ) : null}
      </div>

      <div className="cr-counter__plates">
        <button
          type="button"
          className={`cr-plate cr-plate--primary${primary.blood ? ' cr-plate--blood' : ''}`}
          onClick={primary.action}
          disabled={pending}
          data-testid={primary.testId}
        >
          <span className="cr-plate__label">{primary.label}</span>
          <span className="cr-plate__sub">{primary.sub}</span>
        </button>

        <button
          type="button"
          className="cr-plate"
          onClick={onPresentLast}
          disabled={pending || !live || !last || disputed}
          data-testid="present-last"
        >
          <span className="cr-plate__label">Present at the counter</span>
          <span className="cr-plate__sub">{presentSub}</span>
        </button>

        <button
          type="button"
          className="cr-plate"
          onClick={onRequestClose}
          disabled={pending || !live || closing}
          data-testid="request-close"
        >
          <span className="cr-plate__label">Ask to close the book</span>
          <span className="cr-plate__sub">{closeSub}</span>
        </button>

        <button
          type="button"
          className={`cr-plate cr-plate--sealed${candleOut && live && closing ? ' is-open' : ''}`}
          onClick={onWithdraw}
          disabled={pending || !canCollect}
          data-testid="withdraw"
          aria-describedby="cr-collect-reason"
        >
          <span className="cr-plate__label">
            {!canCollect && !snapshot.settled && !snapshot.slashed ? <Padlock /> : null}
            Collect the remainder
          </span>
          <span className="cr-plate__sub" id="cr-collect-reason">
            {collectSub}
          </span>
        </button>
      </div>

      <span className="cr-sr-only" role="status">
        {pending ? 'The clerk is counting.' : ''}
      </span>
      <span className="cr-sr-only" data-testid="book-state">
        {state}
      </span>
    </section>

    <div className="cr-counter__aside">
      {snapshot.tabId ? (
        <button
          type="button"
          className="cr-margin-link"
          onClick={onReset}
          disabled={pending}
          data-testid="reset-book-small"
        >
          begin a fresh book
        </button>
      ) : null}
      <span className="cr-counter__mode">
        {mode === 'demo' ? 'a demonstration book' : 'the live book'}
      </span>
    </div>
    </>
  );
}
