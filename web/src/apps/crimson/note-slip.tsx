import { useEffect, useRef } from 'react';

import { formatTime, shortAddress } from '../../lib/format';
import type { VoucherRecord } from '../../lib/types';
import { NOTE_STATUS, money, serialText, supplierName } from './utils';

interface Props {
  record: VoucherRecord;
  pinned: boolean;
  live: boolean;
  pending: boolean;
  onClose: () => void;
  onPresent: (record: VoucherRecord) => void;
}

/**
 * The note itself, laid on the ledger: the full voucher, its EIP-712 digest and
 * the merchant's signature, readable by a judge rather than hidden behind a link.
 */
export function NoteSlip({ record, pinned, live, pending, onClose, onPresent }: Props) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (!pinned) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus();
    return () => previous?.focus();
  }, [pinned]);

  const status = NOTE_STATUS[record.status];
  const isPaid = record.status === 'redeemed';
  const isRefused = record.status === 'rejected';
  const isConflicted = record.status === 'conflicted';
  const canPresent = live && record.status === 'signed' && !pending;

  return (
    <>
      {pinned ? (
        <button
          type="button"
          className="cr-slip-veil"
          aria-label="Close the note"
          onClick={onClose}
          tabIndex={-1}
        />
      ) : null}
      <aside
        ref={panelRef}
        className={`cr-slip cr-slip--${record.status}${pinned ? ' is-pinned' : ''}`}
        role="dialog"
        aria-label={`Note of hand ${serialText(record.voucher.number)}`}
        data-testid="note-slip"
      >
        <button
          ref={closeRef}
          type="button"
          className="cr-slip__close"
          onClick={onClose}
          aria-label="Close the note"
          tabIndex={pinned ? 0 : -1}
        >
          close
        </button>

        <header className="cr-slip__head">
          <p className="cr-smallcaps">Presented to the house</p>
          <h3 className="cr-slip__title">The Note of Hand</h3>
          <p className="cr-slip__serial">{serialText(record.voucher.number)}</p>
          <p className={`cr-slip__status cr-slip__status--${record.status}`}>
            {status} · {money(record.voucher.amount)} AVAX
          </p>
        </header>

      <dl className="cr-slip__fields">
        <div>
          <dt>The bearer</dt>
          <dd>
            {supplierName(record.voucher.supplier)}
            <span className="cr-mono cr-slip__addr">{record.voucher.supplier}</span>
          </dd>
        </div>
        <div>
          <dt>Running total</dt>
          <dd className="cr-money">{money(record.voucher.runningTotal)} AVAX</dd>
        </div>
        <div>
          <dt>Against the tab</dt>
          <dd className="cr-mono cr-slip__tab">{record.voucher.tabId}</dd>
        </div>
        <div>
          <dt>Signed by</dt>
          <dd className="cr-mono">{shortAddress(record.signer, 10, 8)}</dd>
        </div>
      </dl>

      {isPaid && record.redeemedAt ? (
        <p className="cr-slip__disposition">
          Paid in coin at {formatTime(record.redeemedAt)}. The serial {serialText(record.voucher.number)}{' '}
          is now the highest the house has accepted.
        </p>
      ) : null}
      {isRefused ? (
        <p className="cr-slip__disposition cr-slip__disposition--refused">
          Refused at the counter. {record.note ?? 'The house would not take the note.'}
        </p>
      ) : null}
      {isConflicted ? (
        <p className="cr-slip__disposition cr-slip__disposition--conflicted">
          This serial carries two bodies. The two notes are laid on the book and the wax decides.
        </p>
      ) : null}

      <section className="cr-slip__proof" aria-label="The cryptographic proof">
        <p className="cr-smallcaps">EIP-712 digest</p>
        <p className="cr-mono cr-slip__hash" data-testid="note-digest">
          {record.digest}
        </p>
        <p className="cr-smallcaps">Signature</p>
        <p className="cr-mono cr-slip__hash">{record.signature}</p>
      </section>

      <footer className="cr-slip__foot">
        {canPresent ? (
          <button
            type="button"
            className="cr-plate cr-plate--small"
            onClick={() => onPresent(record)}
            disabled={pending}
            data-testid="present-this-note"
          >
            Present this note at the counter
          </button>
        ) : (
          <p className="cr-slip__hint">
            {isPaid
              ? 'The house has already paid this note.'
              : isRefused
                ? 'A refused note is kept as it fell: torn, and of no value.'
                : isConflicted
                  ? 'The branding above is the only sentence this note can now receive.'
                  : 'The book is shut; notes cannot be presented.'}
          </p>
        )}
        <button type="button" className="cr-margin-link" onClick={onClose}>
          set the note down
        </button>
      </footer>
      </aside>
    </>
  );
}
