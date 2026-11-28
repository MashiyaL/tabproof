/**
 * The bank.
 *
 * Composition, top to bottom: a full-viewport hall (stone, one lamp, slow video
 * and grain) behind a leather desk; the house plaque; an open two-page book
 * whose left page is the bond register and whose right page is the notes of
 * hand (or, when the merchant cheats, the branding); then the brass counter.
 * The book is the only container: no cards, panels or navigation.
 *
 * All data comes from `useLedger()`; this file owns overlays (the note slip,
 * the writing leaf) and routes the counter's actions to the ledger. Every
 * visual component lives beside it, with styles in bank.css.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { runtimeConfig } from '../../lib/chain';
import { DEMO_CHAIN_ID, DEMO_CONTRACT_ADDRESS } from '../../lib/demoConfig';
import { identifyNote, readNote } from '../../lib/noteShare';
import { useLedger } from '../../lib/tabproof';
import type { SignVoucherInput } from '../../lib/ledger';
import type { VoucherRecord } from '../../lib/types';
import { BondRegister } from './bond-register';
import { BondPlate } from './bond-plate';
import { Branding } from './branding';
import { Ceremony, useRite } from './ceremony';
import { Counter } from './counter';
import { Hall } from './hall';
import { useHallLight, useNow, useReducedMotion } from './hooks';
import { NoteComposer } from './note-composer';
import { Notice } from './notice';
import { NotesOfHand } from './notes-of-hand';
import { ChainClasp } from './ornaments';
import { Plaque } from './plaque';
import { TourPanel } from './tour-panel';
import { useTour } from './tour';
import { WalletPlate } from './wallet-plate';
import { houseState, isLive, lastUnpaid, secondsLeft, slipLine } from './utils';
import './bank.css';

export default function BankApp() {
  const { snapshot, mode, actions, pending, error } = useLedger();
  const reduced = useReducedMotion();
  const { rite, play } = useRite(reduced);
  const state = houseState(snapshot);
  const now = useNow(state === 'closing');
  const remaining = secondsLeft(snapshot, now);
  const disputed = Boolean(snapshot.equivocation);

  const [composerOpen, setComposerOpen] = useState(false);
  // Which bond plate is open, if any: the two places money enters the book.
  const [bondPlate, setBondPlate] = useState<'bond' | 'coin' | null>(null);
  const [activeDigest, setActiveDigest] = useState<string | null>(null);
  const [pinned, setPinned] = useState(false);
  const [bookKey, setBookKey] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  // A note refused at the counter is marked in the ledger, but the shared
  // hook only re-reads the snapshot after a successful action. Keep a local
  // overlay so a refused note turns to REFUSED (torn) the moment the clerk
  // turns it away, not after the next unrelated action.
  const [refusals, setRefusals] = useState<Record<string, string>>({});
  // Notes that arrived as a line of text rather than from this session: the
  // bearer pastes one in and it joins the right page beside the rest.
  const [takenIn, setTakenIn] = useState<VoucherRecord[]>([]);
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

  // The snapshot with refused notes overlaid as the ledger will show them,
  // and any note that was pasted in behind it.
  const display = useMemo(() => {
    const known = new Set(snapshot.vouchers.map((record) => record.digest));
    return {
      ...snapshot,
      vouchers: [
        ...snapshot.vouchers.map((record) =>
          record.status === 'signed' && refusals[record.digest] !== undefined
            ? { ...record, status: 'rejected' as const, note: refusals[record.digest] ?? null }
            : record,
        ),
        ...takenIn.filter((record) => !known.has(record.digest)),
      ],
    };
  }, [snapshot, refusals, takenIn]);

  const presentNote = useCallback(
    async (record: VoucherRecord) => {
      closeSlip();
      try {
        await actions.redeem(record);
        setTakenIn((previous) =>
          previous.map((entry) =>
            entry.digest === record.digest
              ? { ...entry, status: 'redeemed' as const, redeemedAt: Math.floor(Date.now() / 1000) }
              : entry,
          ),
        );
        play('pay', slipLine(record));
      } catch (reason) {
        markRefused(record, reason);
        play('refuse');
      }
    },
    [actions, closeSlip, markRefused, play],
  );

  /**
   * Take a note in from the line of text a merchant sends.
   *
   * The note is identified against the book's own domain (its chain and
   * contract) so a note that travelled is read exactly as the one that was
   * signed. Anything unreadable throws a sentence for the bearer, not a parse
   * error.
   */
  const takeInNote = useCallback(
    async (text: string) => {
      const shared = readNote(text);
      const config = runtimeConfig();
      const chainId = mode === 'chain' ? config.chainId : DEMO_CHAIN_ID;
      const address = mode === 'chain' ? config.contractAddress : DEMO_CONTRACT_ADDRESS;
      if (!address) throw new Error('The house is not open on this network yet, so no note can be taken in.');
      const { digest, signer } = await identifyNote(shared, chainId, address);
      setTakenIn((previous) =>
        previous.some((entry) => entry.digest === digest)
          ? previous
          : [
              ...previous,
              { ...shared, signer, digest, status: 'signed' as const, redeemedAt: null, note: null },
            ],
      );
      play('write');
    },
    [mode, play],
  );

  const presentLast = useCallback(async () => {
    const target = lastUnpaid(display.vouchers);
    if (!target) return;
    await presentNote(target);
  }, [display.vouchers, presentNote]);

  const openBond = useCallback(async () => {
    await actions.openTab();
    setBookKey((key) => key + 1);
    closeSlip();
    play('bond');
  }, [actions, closeSlip, play]);

  // The counter asks for the sum before anything is sealed. The walk below
  // still seals the mode's default, the way it always has.
  const askForBond = useCallback(() => {
    closeSlip();
    setBondPlate('bond');
  }, [closeSlip]);

  const sealBond = useCallback(
    async (amount: bigint) => {
      await actions.openTab(amount);
      setBookKey((key) => key + 1);
      closeSlip();
      play('bond');
    },
    [actions, closeSlip, play],
  );

  const askForCoin = useCallback(() => {
    setBondPlate('coin');
  }, []);

  const addCoin = useCallback(
    async (amount: bigint) => {
      await actions.topUp(amount);
    },
    [actions],
  );

  const askToClose = useCallback(async () => {
    await actions.requestClose();
  }, [actions]);

  const withdraw = useCallback(async () => {
    await actions.withdrawRemainder();
    play('collect');
  }, [actions, play]);

  const brand = useCallback(async () => {
    closeSlip();
    await actions.reportEquivocation();
    play('brand');
  }, [actions, closeSlip, play]);

  const resetBook = useCallback(async () => {
    await actions.reset();
    setComposerOpen(false);
    closeSlip();
    setBookKey((key) => key + 1);
    setNotice(null);
    setRefusals({});
    setTakenIn([]);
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

  // The walk drives exactly the same actions, rites and all.
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const writeNote = useCallback(
    async (input: { supplier: `0x${string}`; amount: bigint; number?: number; runningTotal?: bigint }) => {
      await actions.signVoucher(input);
      play('write');
    },
    [actions, play],
  );
  const tourApi = useMemo(
    () => ({
      snapshot: () => snapshotRef.current,
      reset: resetBook,
      sealBond: openBond,
      writeNote,
      present: presentNote,
      brand,
      askClose: askToClose,
      collect: withdraw,
    }),
    [askToClose, brand, openBond, presentNote, resetBook, withdraw, writeNote],
  );
  const tour = useTour(tourApi);

  const rootRef = useRef<HTMLDivElement>(null);
  useHallLight(rootRef, reduced);

  // The ledger already surfaces its own failure as the clerk's notice; this
  // just keeps a rejected action from becoming an unhandled rejection.
  const quiet = (action: () => Promise<unknown>) => () => {
    void action().catch(() => undefined);
  };

  return (
    <div
      ref={rootRef}
      className={`bank${disputed ? ' is-branded' : ''}${reduced ? ' is-still' : ''}`}
      data-state={state}
      data-mode={mode}
      data-rite={rite?.kind}
    >
      <Hall brand={disputed} />

      <main className="bk-stage">
        <Plaque />
        <WalletPlate mode={mode} />
        <div className="bk-wall">
          <TourPanel tour={tour} />
          <Notice mode={mode} />
        </div>

        <div className="bk-book-area">
          <div className="bk-book-wrap">
            <div className="bk-book" key={bookKey}>
              <div className="bk-page bk-page--left">
                <BondRegister
                  snapshot={snapshot}
                  mode={mode}
                  now={now}
                  pending={pending}
                  onTopUp={askForCoin}
                />
              </div>
              <div className="bk-page bk-page--right">
                {snapshot.equivocation ? (
                  <Branding
                    snapshot={snapshot}
                    equivocation={snapshot.equivocation}
                    pending={pending}
                    onBrand={quiet(brand)}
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
                    onTakeIn={takeInNote}
                    chain={mode === 'chain'}
                  />
                )}
              </div>
              <span className="bk-book__spine" aria-hidden="true" />
              <ChainClasp open={state === 'settled' || (remaining !== null && remaining <= 0)} />
            </div>
          </div>

          <Counter
            snapshot={display}
            mode={mode}
            state={state}
            pending={pending}
            remaining={remaining}
            onOpenBond={askForBond}
            onSealNote={openComposer}
            onPresentLast={quiet(presentLast)}
            onRequestClose={quiet(askToClose)}
            onWithdraw={quiet(withdraw)}
            onReset={quiet(resetBook)}
            onBrand={quiet(brand)}
          />
        </div>
      </main>

      {notice ? (
        <p className="bk-notice" role="status">
          <span className="bk-smallcaps">the clerk</span>
          {notice}
        </p>
      ) : null}

      <Ceremony rite={rite} />

      {bondPlate ? (
        <BondPlate
          snapshot={snapshot}
          mode={mode}
          pending={pending}
          kind={bondPlate}
          onClose={() => setBondPlate(null)}
          onSeal={bondPlate === 'bond' ? sealBond : addCoin}
        />
      ) : null}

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
