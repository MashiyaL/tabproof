import { useState, type CSSProperties } from 'react';

import { shortAddress } from '../../lib/format';
import type { LedgerSnapshot, VoucherRecord } from '../../lib/types';
import { NoteSlip } from './note-slip';
import { Rule } from './ornaments';
import { NOTE_STATUS, isLive, money, serialText, supplierName } from './utils';

type Vars = CSSProperties & Record<`--${string}`, string | number>;

interface Props {
  snapshot: LedgerSnapshot;
  activeDigest: string | null;
  pinned: boolean;
  pending: boolean;
  onOpen: (digest: string) => void;
  onHover: (digest: string | null) => void;
  onClose: () => void;
  onPresent: (record: VoucherRecord) => void;
  onTakeIn: (text: string) => Promise<void>;
  /** The book acts on the chain, so a note may be presented from any wallet. */
  chain: boolean;
}

/** The right page: one ruled line per note, newest at the top. */
export function NotesOfHand({
  snapshot,
  activeDigest,
  pinned,
  pending,
  onOpen,
  onHover,
  onClose,
  onPresent,
  onTakeIn,
  chain,
}: Props) {
  const [intakeOpen, setIntakeOpen] = useState(false);
  const [paste, setPaste] = useState('');
  const [intakeError, setIntakeError] = useState<string | null>(null);
  const [intakeTaken, setIntakeTaken] = useState(false);
  const newestFirst = [...snapshot.vouchers].sort((a, b) => b.voucher.number - a.voucher.number);
  const blanks = Math.max(0, 6 - newestFirst.length);
  const active = newestFirst.find((record) => record.digest === activeDigest) ?? null;
  const live = isLive(snapshot) || chain;

  return (
    <div className="bk-notes">
      <header className="bk-page-head">
        <p className="bk-page-head__house">
          <span className="bk-supplier-mark">
            <img src="/media/hall/supplier.webp" alt="" draggable={false} />
          </span>
          <span>the bearers</span>
        </p>
        <h2 className="bk-page-head__title" id="bk-notes-title">
          The Notes of Hand
        </h2>
        <Rule />
        <p className="bk-notes__order">newest at the top · paid in the order presented</p>

        <div className="bk-notes__intake">
          {intakeOpen ? (
            <form
              className="bk-intake"
              onSubmit={(event) => {
                event.preventDefault();
                setIntakeError(null);
                setIntakeTaken(false);
                void onTakeIn(paste)
                  .then(() => {
                    setPaste('');
                    setIntakeOpen(false);
                    setIntakeTaken(true);
                  })
                  .catch((reason: unknown) => {
                    setIntakeError(reason instanceof Error ? reason.message : String(reason));
                  });
              }}
            >
              <label className="bk-smallcaps" htmlFor="bk-intake-text">
                Paste the line the merchant sent you
              </label>
              <textarea
                id="bk-intake-text"
                className="bk-intake__field"
                value={paste}
                rows={2}
                spellCheck={false}
                placeholder="tabproof:v1:…"
                onChange={(event) => setPaste(event.target.value)}
                data-testid="note-paste"
              />
              {intakeError ? (
                <p className="bk-intake__error" role="alert" data-testid="note-paste-error">
                  {intakeError}
                </p>
              ) : null}
              <div className="bk-intake__actions">
                <button
                  type="submit"
                  className="bk-plate bk-plate--small"
                  disabled={!paste.trim()}
                  data-testid="take-in-submit"
                >
                  Take the note
                </button>
                <button
                  type="button"
                  className="bk-margin-link"
                  onClick={() => {
                    setIntakeOpen(false);
                    setIntakeError(null);
                  }}
                >
                  leave it
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              className="bk-margin-link bk-notes__intake-open"
              onClick={() => {
                setIntakeOpen(true);
                setIntakeTaken(false);
                setIntakeError(null);
              }}
              data-testid="take-in-note"
            >
              take in a note
            </button>
          )}
          {intakeTaken ? (
            <p className="bk-notes__intake-done" role="status">
              The note is in the book. Press its line to read it, then present it at the counter.
            </p>
          ) : null}
        </div>
      </header>

      <div className="bk-notes__columns" aria-hidden="true">
        <span>serial</span>
        <span>the bearer</span>
        <span>sum</span>
        <span>running</span>
      </div>

      <ul className="bk-notes__list" aria-labelledby="bk-notes-title">
        {newestFirst.length === 0 ? (
          <li className="bk-notes__empty" data-testid="notes-empty">
            <span className="bk-notes__empty-margin" aria-hidden="true">
              {snapshot.tabId ? 'first entry' : 'no entry'}
            </span>
            <div>
              <p>
                {snapshot.tabId
                  ? 'No notes have been written yet. The first promise will lie here, in the merchant’s own hand.'
                  : 'No notes are offered while the book is closed.'}
              </p>
              {snapshot.tabId ? (
                <p className="bk-notes__empty-guide" aria-hidden="true">
                  <span>№ &nbsp;—</span>
                  <span>the bearer</span>
                  <span>a sum in AVAX</span>
                  <span>running</span>
                </p>
              ) : null}
            </div>
          </li>
        ) : null}

        {newestFirst.map((record, index) => {
          const status = NOTE_STATUS[record.status];
          const selected = record.digest === activeDigest;
          return (
            <li key={`${record.digest}-${record.status}`} className="bk-notes__item">
              <button
                type="button"
                className={`bk-note bk-note--${record.status}${selected ? ' is-read' : ''}`}
                style={{ '--bk-row': index } as Vars}
                onMouseEnter={() => onHover(record.digest)}
                onMouseLeave={() => onHover(null)}
                onFocus={() => onHover(record.digest)}
                onClick={() => onOpen(record.digest)}
                aria-haspopup="dialog"
                aria-label={`${serialText(record.voucher.number)}, ${supplierName(record.voucher.supplier)}, ${money(record.voucher.amount)} AVAX, ${status.toLowerCase()}. Open the note.`}
                data-testid={`note-row-${record.voucher.number}`}
                data-status={record.status}
              >
                <span className="bk-note__serial">
                  <span className="bk-note__number">{serialText(record.voucher.number)}</span>
                  <span className={`bk-note__stamp bk-note__stamp--${record.status}`}>{status}</span>
                </span>
                <span className="bk-note__supplier">
                  <span className="bk-note__name">{supplierName(record.voucher.supplier)}</span>
                  <span className="bk-note__addr">{shortAddress(record.voucher.supplier, 6, 4)}</span>
                </span>
                <span className="bk-note__amount">
                  {money(record.voucher.amount)} <span className="bk-note__unit">AVAX</span>
                </span>
                <span className="bk-note__running">
                  {money(record.voucher.runningTotal)}{' '}
                  <span className="bk-note__unit">AVAX</span>
                </span>
                <span className="bk-note__tear" aria-hidden="true" />
              </button>
            </li>
          );
        })}

        {Array.from({ length: blanks }, (_, index) => (
          <li key={`blank-${index}`} className="bk-notes__blank" aria-hidden="true" />
        ))}
      </ul>

      <footer className="bk-notes__foot">
        <p>
          Every promise is paid in coin from the bond. A serial once accepted is struck from the
          book; offered again, it is refused.
        </p>
        <span className="bk-notes__count">
          {snapshot.vouchers.length} {snapshot.vouchers.length === 1 ? 'note' : 'notes'} entered
        </span>
      </footer>

      {active && !snapshot.equivocation ? (
        <NoteSlip
          record={active}
          pinned={pinned}
          live={live}
          pending={pending}
          onClose={onClose}
          onPresent={onPresent}
        />
      ) : null}
    </div>
  );
}
