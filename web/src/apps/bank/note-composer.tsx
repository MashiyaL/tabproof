import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { parseEther } from 'viem';

import { DEMO_SUPPLIERS } from '../../lib/demoConfig';
import { humanError } from '../../lib/errors';
import { shortAddress } from '../../lib/format';
import type { SignVoucherInput } from '../../lib/ledger';
import type { LedgerSnapshot, Voucher } from '../../lib/types';
import { useReducedMotion } from './hooks';
import { Rule, Wax } from './ornaments';
import {
  exactWei,
  lastUnpaid,
  money,
  previewDigest,
  serialText,
  supplierName,
  type LedgerMode,
} from './utils';

interface Props {
  snapshot: LedgerSnapshot;
  mode: LedgerMode;
  pending: boolean;
  onClose: () => void;
  onSeal: (input: SignVoucherInput) => Promise<void>;
}

type Stage = 'draft' | 'pressing';

const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

/**
 * A note is written before it is sealed. The voucher and its EIP-712 digest are
 * laid out in full first, so the merchant sees exactly what the wax will bind.
 */
export function NoteComposer({ snapshot, mode, pending, onClose, onSeal }: Props) {
  const [supplierIndex, setSupplierIndex] = useState(0);
  const [amountText, setAmountText] = useState('1');
  const [cheat, setCheat] = useState(false);
  const [stage, setStage] = useState<Stage>('draft');
  const [problem, setProblem] = useState<string | null>(null);
  const reduced = useReducedMotion();
  const amountRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Stage>('draft');
  stageRef.current = stage;

  const latestUnpaid = lastUnpaid(snapshot.vouchers);
  const supplier = DEMO_SUPPLIERS[supplierIndex] ?? DEMO_SUPPLIERS[0]!;
  // The next clean serial sits above everything this tab has written, paid or
  // not: lastNumber only advances at the counter, so an unpaid note must not
  // let the next note fall back onto its number.
  const nextSerial =
    Math.max(snapshot.lastNumber, ...snapshot.vouchers.map((entry) => entry.voucher.number)) + 1;
  const serial = cheat && latestUnpaid ? latestUnpaid.voucher.number : nextSerial;

  const amountWei = parseAmount(amountText);
  // A running total can only grow as notes are written, even while earlier
  // notes still wait unpaid at the counter.
  const baseRunning = snapshot.vouchers.reduce<bigint>(
    (highest, entry) => (entry.voucher.runningTotal > highest ? entry.voucher.runningTotal : highest),
    snapshot.lastRunningTotal,
  );
  const runningTotal = amountWei !== null ? baseRunning + amountWei : null;
  const remaining = snapshot.bond > snapshot.paidOut ? snapshot.bond - snapshot.paidOut : 0n;

  const voucher: Voucher | null =
    snapshot.tabId && supplier && amountWei !== null && amountWei > 0n && runningTotal !== null
      ? { tabId: snapshot.tabId, number: serial, amount: amountWei, runningTotal, supplier: supplier.address }
      : null;

  const digest = useMemo(() => (voucher ? previewDigest(mode, voucher) : null), [mode, voucher]);

  let invalid: string | null = null;
  if (!amountText.trim()) {
    invalid = 'The clerk needs a sum before writing the note.';
  } else if (amountWei === null || amountWei <= 0n) {
    invalid = 'A note must promise a positive sum in AVAX.';
  } else if (runningTotal !== null && runningTotal > snapshot.bond) {
    invalid = `The running total would pass the bond of ${money(snapshot.bond)} AVAX.`;
  } else if (amountWei !== null && snapshot.paidOut + amountWei > snapshot.bond) {
    invalid = `The bond cannot cover that note. Only ${money(remaining)} AVAX remains against it.`;
  }

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    amountRef.current?.focus();
    amountRef.current?.select();

    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || !panelRef.current) return;
      const focusable = panelRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      previous?.focus();
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      if (stageRef.current === 'draft') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  function pickCheat(next: boolean) {
    setCheat(next);
    if (!next || !latestUnpaid) return;
    if (latestUnpaid.voucher.supplier.toLowerCase() === supplier.address.toLowerCase()) {
      const alternative = DEMO_SUPPLIERS.findIndex(
        (candidate) => candidate.address.toLowerCase() !== latestUnpaid.voucher.supplier.toLowerCase(),
      );
      if (alternative >= 0) setSupplierIndex(alternative);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (stage !== 'draft' || pending || invalid || !voucher) return;
    setProblem(null);
    setStage('pressing');
    if (!reduced) await wait(420);
    try {
      await onSeal({
        supplier: voucher.supplier,
        amount: voucher.amount,
        number: voucher.number,
        runningTotal: voucher.runningTotal,
      });
      if (!reduced) await wait(200);
      onClose();
    } catch (error) {
      setStage('draft');
      // A wallet refusal is a sentence, not a viem stack trace.
      setProblem(humanError(error));
    }
  }

  return (
    <div
      className="bk-composer"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && stage === 'draft') onClose();
      }}
    >
      <div
        ref={panelRef}
        className={`bk-composer__leaf${stage === 'pressing' ? ' is-pressing' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="bk-composer-title"
        data-testid="note-composer"
      >
        <span className="bk-composer__stitch" aria-hidden="true" />
        <header className="bk-composer__head">
          <p className="bk-smallcaps">A note of hand, before the wax</p>
          <h2 id="bk-composer-title" className="bk-composer__title">
            Write a promise
          </h2>
          <Rule />
        </header>

        <form className="bk-composer__form" onSubmit={submit}>
          <fieldset className="bk-field" disabled={stage !== 'draft'}>
            <legend className="bk-smallcaps">To the bearer</legend>
            <div className="bk-suppliers">
              {DEMO_SUPPLIERS.map((candidate, index) => (
                <label
                  key={candidate.address}
                  className={`bk-supplier${supplierIndex === index ? ' is-picked' : ''}`}
                >
                  <input
                    type="radio"
                    name="supplier"
                    value={candidate.address}
                    checked={supplierIndex === index}
                    onChange={() => setSupplierIndex(index)}
                  />
                  <span className="bk-supplier__name">{candidate.label}</span>
                  <span className="bk-supplier__addr">{shortAddress(candidate.address, 6, 4)}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="bk-amount">
            <label className="bk-smallcaps" htmlFor="bk-amount-input">
              The sum promised
            </label>
            <div className="bk-amount__field">
              <input
                id="bk-amount-input"
                ref={amountRef}
                className="bk-amount__input"
                value={amountText}
                onChange={(event) => setAmountText(event.target.value.replace(',', '.'))}
                inputMode="decimal"
                autoComplete="off"
                spellCheck={false}
                disabled={stage !== 'draft'}
                aria-describedby="bk-amount-note"
              />
              <span className="bk-amount__unit">AVAX</span>
            </div>
            <p id="bk-amount-note" className="bk-amount__note">
              {money(remaining)} AVAX still stands in the bond.
            </p>
          </div>

          {latestUnpaid ? (
            <div className={`bk-temptation${cheat ? ' is-taken' : ''}`}>
              <label className="bk-temptation__label">
                <input
                  type="checkbox"
                  checked={cheat}
                  onChange={(event) => pickCheat(event.target.checked)}
                  disabled={stage !== 'draft'}
                  data-testid="cheat-toggle"
                />
                <span>
                  Write this on serial {serialText(latestUnpaid.voucher.number)} instead - a second
                  note on a number already promised.
                </span>
              </label>
              <p className="bk-temptation__warning">
                The book will catch the two bodies. The bond will be struck and the merchant branded.
              </p>
            </div>
          ) : null}

          <section className="bk-voucher" aria-label="The exact voucher">
            <p className="bk-smallcaps">The voucher</p>
            <dl className="bk-voucher__fields">
              <div>
                <dt>Serial</dt>
                <dd data-testid="composer-serial">{serialText(serial)}</dd>
              </div>
              <div>
                <dt>The bearer</dt>
                <dd>
                  {supplierName(supplier.address)}
                  <span className="bk-voucher__sub">{supplier.address}</span>
                </dd>
              </div>
              <div>
                <dt>The sum</dt>
                <dd>
                  {amountWei !== null ? `${money(amountWei)} AVAX` : '-'}
                  {amountWei !== null ? <span className="bk-voucher__sub">{exactWei(amountWei)}</span> : null}
                </dd>
              </div>
              <div>
                <dt>Running total</dt>
                <dd className="bk-money">
                  {runningTotal !== null ? `${money(runningTotal)} AVAX` : '-'}
                </dd>
              </div>
              <div>
                <dt>Against the tab</dt>
                <dd className="bk-mono bk-voucher__tab">{snapshot.tabId ?? '-'}</dd>
              </div>
            </dl>
            <div className="bk-voucher__digest">
              <p className="bk-smallcaps">EIP-712 digest</p>
              <p className="bk-mono" data-testid="composer-digest">
                {digest ?? 'the digest will appear when the wallet seals it'}
              </p>
            </div>
          </section>

          {invalid ? <p className="bk-composer__problem">{invalid}</p> : null}
          {problem ? (
            <p className="bk-composer__problem" role="alert">
              The counter would not take it: {problem}
            </p>
          ) : null}

          <div className="bk-composer__actions">
            <button
              type="button"
              className="bk-plate bk-plate--quiet"
              onClick={onClose}
              disabled={stage !== 'draft'}
            >
              <span className="bk-plate__label">Set it down</span>
            </button>
            <button
              type="submit"
              className="bk-plate bk-plate--primary"
              disabled={Boolean(invalid) || pending || stage !== 'draft'}
              data-testid="seal-submit"
            >
              {cheat ? 'Seal the false note' : 'Seal the note with wax'}
            </button>
          </div>
        </form>

        {stage === 'pressing' ? (
          <div className="bk-composer__stamp" aria-hidden="true">
            <Wax size={132} />
            <span>the wax takes the impression</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** "1.5" -> 1500000000000000000n; anything else -> null. */
function parseAmount(input: string): bigint | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  try {
    return parseEther(trimmed);
  } catch {
    return null;
  }
}
