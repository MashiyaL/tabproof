/**
 * The Crimson bank.
 *
 * Composition, top to bottom: a full-viewport hall (stone, one lamp, slow video
 * and grain) behind a leather desk; the house plaque; an open two-page book
 * whose left page is the bond register and whose right page is the notes of
 * hand (or, when the merchant cheats, the branding); then the brass counter.
 * The book is the only container: no cards, panels or navigation.
 *
 * All data comes from `useLedger()`; this file owns overlays (the note slip,
 * the writing leaf) and routes the counter's actions to the ledger. Every
 * visual component lives beside it, with styles in crimson.css.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useLedger } from '../../lib/tabproof';
import type { SignVoucherInput } from '../../lib/ledger';
import type { VoucherRecord } from '../../lib/types';
import { BondRegister } from './bond-register';
import { Branding } from './branding';
import { Ceremony, useRite } from './ceremony';
import { Counter } from './counter';
import { Hall } from './hall';
import { useNow, useReducedMotion } from './hooks';
import { NoteComposer } from './note-composer';
import { Notice } from './notice';
import { NotesOfHand } from './notes-of-hand';
import { ChainClasp } from './ornaments';
import { Plaque } from './plaque';
import { houseState, isLive, lastUnpaid, secondsLeft, slipLine } from './utils';
import './crimson.css';

export default function CrimsonApp() {
  const { snapshot, mode, actions, pending, error } = useLedger();
  const reduced = useReducedMotion();
  const { rite, play } = useRite(reduced);
  const state = houseState(snapshot);
  const now = useNow(state === 'closing');
  const remaining = secondsLeft(snapshot, mode, now);
  const disputed = Boolean(snapshot.equivocation);

  const [composerOpen, setComposerOpen] = useState(false);
  const [activeDigest, setActiveDigest] = useState<string | null>(null);
  const [pinned, setPinned] = useState(false);
  const [bookKey, setBookKey] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  // A note refused at the counter is marked in the ledger, but the shared
  // hook only re-reads the snapshot after a successful action. Keep a local
  // overlay so a refused note turns to REFUSED (torn) the moment the clerk
  // turns it away, not after the next unrelated action.
  const [refusals, setRefusals] = useState<Record<string, string>>({});
  const pinnedRef = useRef(false);
  pinnedRef.current = pinned;

  useEffect(() => {
    if (!error) return;
    setNotice(error);
    const id = window.setTimeout(() => setNotice(null), 9000);
    return () => window.clearTimeout(id);
  }, [error]);

  useEffect(() => {
    if (!disputed) return;
    setComposerOpen(false);
    setActiveDigest(null);
    setPinned(false);
  }, [disputed]);

  const closeSlip = useCallback(() => {
    setActiveDigest(null);
    setPinned(false);
  }, []);

  const openSlip = useCallback((digest: string) => {
    setActiveDigest(digest);
    setPinned(true);
  }, []);

  const hoverSlip = useCallback((digest: string | null) => {
    if (!pinnedRef.current) setActiveDigest(digest);
  }, []);

  const markRefused = useCallback((record: VoucherRecord, reason: unknown) => {
    setRefusals((previous) => {
      if (previous[record.digest]) return previous;
      return {
        ...previous,
        [record.digest]: reason instanceof Error ? reason.message : String(reason),
      };
    });
  }, []);

  // The snapshot with refused notes overlaid as the ledger will show them.
  const display = useMemo(
    () => ({
      ...snapshot,
      vouchers: snapshot.vouchers.map((record) =>
        record.status === 'signed' && refusals[record.digest] !== undefined
          ? { ...record, status: 'rejected' as const, note: refusals[record.digest] ?? null }
          : record,
      ),
    }),
    [snapshot, refusals],
  );

  const presentNote = useCallback(
    (record: VoucherRecord) => {
      closeSlip();
      void actions
        .redeem(record)
        .then(() => play('pay', slipLine(record)))
        .catch((reason) => {
          markRefused(record, reason);
          play('refuse');
        });
    },
    [actions, closeSlip, markRefused, play],
  );

  const presentLast = useCallback(() => {
    const target = lastUnpaid(display.vouchers);
    if (!target) return;
    void actions
      .redeem(target)
      .then(() => play('pay', slipLine(target)))
      .catch((reason) => {
        markRefused(target, reason);
        play('refuse');
      });
  }, [actions, display.vouchers, markRefused, play]);

  const openBond = useCallback(() => {
    void actions
      .openTab()
      .then(() => {
        setBookKey((key) => key + 1);
        closeSlip();
        play('bond');
      })
      .catch(() => undefined);
  }, [actions, closeSlip, play]);

  const topUp = useCallback(() => {
    void actions.topUp().catch(() => undefined);
  }, [actions]);

  const askToClose = useCallback(() => {
    void actions.requestClose().catch(() => undefined);
  }, [actions]);

  const withdraw = useCallback(() => {
    void actions
      .withdrawRemainder()
      .then(() => play('collect'))
      .catch(() => undefined);
  }, [actions, play]);

  const brand = useCallback(() => {
    closeSlip();
    void actions
      .reportEquivocation()
      .then(() => play('brand'))
      .catch(() => undefined);
  }, [actions, closeSlip, play]);

  const resetBook = useCallback(() => {
    void actions
      .reset()
      .then(() => {
        setComposerOpen(false);
        closeSlip();
        setBookKey((key) => key + 1);
        setNotice(null);
        setRefusals({});
      })
      .catch(() => undefined);
  }, [actions, closeSlip]);

  const openComposer = useCallback(() => {
    if (!isLive(snapshot)) return;
    closeSlip();
    setComposerOpen(true);
  }, [closeSlip, snapshot]);

  const sealNote = useCallback(
    async (input: SignVoucherInput) => {
      await actions.signVoucher(input);
      play('write');
    },
    [actions, play],
  );

  return (
    <div
      className={`crimson${disputed ? ' is-branded' : ''}${reduced ? ' is-still' : ''}`}
      data-state={state}
      data-mode={mode}
      data-rite={rite?.kind}
    >
      <Hall brand={disputed} />

      <main className="cr-stage">
        <Plaque />
        <Notice mode={mode} />

        <div className="cr-book-area">
          <div className="cr-book-wrap">
            <div className="cr-book" key={bookKey}>
              <div className="cr-page cr-page--left">
                <BondRegister
                  snapshot={snapshot}
                  mode={mode}
                  now={now}
                  pending={pending}
                  onTopUp={topUp}
                />
              </div>
              <div className="cr-page cr-page--right">
                {snapshot.equivocation ? (
                  <Branding
                    snapshot={snapshot}
                    equivocation={snapshot.equivocation}
                    pending={pending}
                    onBrand={brand}
                  />
                ) : (
                  <NotesOfHand
                    snapshot={display}
                    activeDigest={activeDigest}
                    pinned={pinned}
                    pending={pending}
                    onOpen={openSlip}
                    onHover={hoverSlip}
                    onClose={closeSlip}
                    onPresent={presentNote}
                  />
                )}
              </div>
              <span className="cr-book__spine" aria-hidden="true" />
              <ChainClasp open={state === 'settled' || (remaining !== null && remaining <= 0)} />
            </div>
          </div>

          <Counter
            snapshot={display}
            mode={mode}
            state={state}
            pending={pending}
            remaining={remaining}
            onOpenBond={openBond}
            onSealNote={openComposer}
            onPresentLast={presentLast}
            onRequestClose={askToClose}
            onWithdraw={withdraw}
            onReset={resetBook}
            onBrand={brand}
          />
        </div>
      </main>

      {notice ? (
        <p className="cr-notice" role="status">
          <span className="cr-smallcaps">the clerk</span>
          {notice}
        </p>
      ) : null}

      <Ceremony rite={rite} />

      {composerOpen && isLive(snapshot) ? (
        <NoteComposer
          snapshot={display}
          mode={mode}
          pending={pending}
          onClose={() => setComposerOpen(false)}
          onSeal={sealNote}
        />
      ) : null}
    </div>
  );
}
