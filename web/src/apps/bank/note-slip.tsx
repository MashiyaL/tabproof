import { useEffect, useRef, useState } from 'react';

import { formatTime, shortAddress } from '../../lib/format';
import { canShare, copyText, shareNote } from '../../lib/noteShare';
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
  const [copied, setCopied] = useState<'copied' | 'failed' | null>(null);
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
          className="bk-slip-veil"
          aria-label="Close the note"
          onClick={onClose}
          tabIndex={-1}
        />
      ) : null}
      <aside
        ref={panelRef}
        className={`bk-slip bk-slip--${record.status}${pinned ? ' is-pinned' : ''}`}
        role="dialog"
        aria-label={`Note of hand ${serialText(record.voucher.number)}`}
        data-testid="note-slip"
      >
        <button
          ref={closeRef}
          type="button"
          className="bk-slip__close"
          onClick={onClose}
          aria-label="Close the note"
          tabIndex={pinned ? 0 : -1}
        >
          close
        </button>

        <header className="bk-slip__head">
          <p className="bk-smallcaps">Presented to the house</p>
          <h3 className="bk-slip__title">The Note of Hand</h3>
          <p className="bk-slip__serial">{serialText(record.voucher.number)}</p>
          <p className={`bk-slip__status bk-slip__status--${record.status}`}>
            {status} · {money(record.voucher.amount)} AVAX
          </p>
        </header>

      <dl className="bk-slip__fields">
        <div>
          <dt>The bearer</dt>
          <dd>
            {supplierName(record.voucher.supplier)}
            <span className="bk-mono bk-slip__addr">{record.voucher.supplier}</span>
          </dd>
        </div>
        <div>
          <dt>Running total</dt>
          <dd className="bk-money">{money(record.voucher.runningTotal)} AVAX</dd>
        </div>
        <div>
          <dt>Against the tab</dt>
          <dd className="bk-mono bk-slip__tab">{record.voucher.tabId}</dd>
        </div>
        <div>
          <dt>Signed by</dt>
          <dd className="bk-mono">{shortAddress(record.signer, 10, 8)}</dd>
        </div>
      </dl>

      {isPaid && record.redeemedAt ? (
        <p className="bk-slip__disposition">
          Paid in coin at {formatTime(record.redeemedAt)}. The serial {serialText(record.voucher.number)}{' '}
          is now the highest the house has accepted.
        </p>
      ) : null}
      {isRefused ? (
        <p className="bk-slip__disposition bk-slip__disposition--refused">
          Refused at the counter. {record.note ?? 'The house would not take the note.'}
        </p>
      ) : null}
      {isConflicted ? (
        <p className="bk-slip__disposition bk-slip__disposition--conflicted">
          This serial carries two bodies. The two notes are laid on the book and the wax decides.
        </p>
      ) : null}

      <section className="bk-slip__proof" aria-label="The cryptographic proof">
        <p className="bk-smallcaps">EIP-712 digest</p>
        <p className="bk-mono bk-slip__hash" data-testid="note-digest">
          {record.digest}
        </p>
        <p className="bk-smallcaps">Signature</p>
        <p className="bk-mono bk-slip__hash">{record.signature}</p>
        {canShare(record) ? (
          <button
            type="button"
            className="bk-margin-link bk-slip__copy"
            onClick={() => {
              void copyText(shareNote(record)).then((ok) => setCopied(ok ? 'copied' : 'failed'));
            }}
            data-testid="copy-note"
          >
            {copied === 'copied'
              ? 'copied - send it to the bearer'
              : copied === 'failed'
                ? 'could not reach the clipboard - select the line by hand'
                : 'Copy the note'}
          </button>
        ) : null}
      </section>

      <footer className="bk-slip__foot">
        {canPresent ? (
          <button
            type="button"
            className="bk-plate bk-plate--small"
            onClick={() => onPresent(record)}
            disabled={pending}
            data-testid="present-this-note"
          >
            Present this note at the counter
          </button>
        ) : (
          <p className="bk-slip__hint">
            {isPaid
              ? 'The house has already paid this note.'
              : isRefused
                ? 'A refused note is kept as it fell: torn, and of no value.'
                : isConflicted
                  ? 'The branding above is the only sentence this note can now receive.'
                  : 'The book is shut; notes cannot be presented.'}
          </p>
        )}
        <button type="button" className="bk-margin-link" onClick={onClose}>
          set the note down
        </button>
      </footer>
      </aside>
    </>
  );
}
