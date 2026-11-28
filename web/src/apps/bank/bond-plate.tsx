/**
 * The bond plate.
 *
 * A bond is the trader's own sum, so the house asks for it instead of taking a
 * fixed five AVAX nobody on a faucet holds. The plate speaks the counter's own
 * language - the parchment leaf, the brass plates, the wax - and it enforces
 * the contract's floor and the wallet's balance in sentences, never by letting
 * a transaction revert.
 */

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { parseEther } from 'viem';

import { humanError } from '../../lib/errors';
import { defaultBond, defaultTopUp, gasReserve, MIN_BOND } from '../../lib/funds';
import type { LedgerSnapshot } from '../../lib/types';
import { useReducedMotion } from './hooks';
import { Rule, Wax } from './ornaments';
import { money, type LedgerMode } from './utils';

interface Props {
  snapshot: LedgerSnapshot;
  mode: LedgerMode;
  pending: boolean;
  /** Which call site opened the plate: a new bond, or a coin added to one. */
  kind: 'bond' | 'coin';
  onClose: () => void;
  onSeal: (amount: bigint) => Promise<void>;
}

type Stage = 'draft' | 'pressing';

const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

export function BondPlate({ snapshot, mode, pending, kind, onClose, onSeal }: Props) {
  // Null until the trader types, so the offered default can still follow the
  // balance and the gas quote as they arrive.
  const [typed, setTyped] = useState<string | null>(null);
  const [reserve, setReserve] = useState<bigint | null>(null);
  const [stage, setStage] = useState<Stage>('draft');
  const [problem, setProblem] = useState<string | null>(null);
  const reduced = useReducedMotion();
  const amountRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Stage>('draft');
  stageRef.current = stage;

  useEffect(() => {
    if (mode !== 'chain') {
      setReserve(0n);
      return;
    }
    let live = true;
    void gasReserve().then((value) => {
      if (live) setReserve(value);
    });
    return () => {
      live = false;
    };
  }, [mode]);

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    amountRef.current?.focus();
    amountRef.current?.select();

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (stageRef.current === 'draft') onClose();
        return;
      }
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
  }, [onClose]);

  const balance = snapshot.traderBalance;
  // Gas is only a cost on a live chain; the demonstration's balances are paper.
  const gas = reserve ?? 0n;
  const spendable = balance === null ? null : balance > gas ? balance - gas : 0n;

  const suggested = kind === 'bond' ? defaultBond(mode) : defaultTopUp(mode);
  // The plate never offers more than the wallet can pay, gas included.
  const offered = spendable !== null && spendable > 0n && suggested > spendable ? spendable : suggested;
  const text = typed ?? money(offered);

  const amount = parseAmount(text);
  const raised = kind === 'coin' && amount !== null ? snapshot.bond + amount : null;

  let invalid: string | null = null;
  if (!text.trim()) {
    invalid = 'The clerk needs a sum before the wax goes on.';
  } else if (amount === null || amount <= 0n) {
    invalid = `A bond is a positive sum in AVAX, written like ${money(MIN_BOND)}.`;
  } else if (amount < MIN_BOND) {
    invalid = `The contract asks at least ${money(MIN_BOND)} AVAX, so the house cannot seal less than that.`;
  } else if (spendable !== null && balance !== null && amount > spendable) {
    invalid =
      mode === 'chain'
        ? `${money(amount)} AVAX and the gas to carry it is more than the ${money(balance)} AVAX your wallet holds.`
        : `The demonstration trader holds ${money(balance)} AVAX, and ${money(amount)} AVAX is more than that.`;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (stage !== 'draft' || pending || invalid || amount === null) return;
    setProblem(null);
    setStage('pressing');
    if (!reduced) await wait(420);
    try {
      await onSeal(amount);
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
        className={`bk-composer__leaf bk-bondplate${stage === 'pressing' ? ' is-pressing' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="bk-bondplate-title"
        data-testid="bond-plate"
      >
        <span className="bk-composer__stitch" aria-hidden="true" />
        <header className="bk-composer__head">
          <p className="bk-smallcaps">
            {kind === 'bond' ? 'The bond, before the wax' : 'A coin for the standing bond'}
          </p>
          <h2 id="bk-bondplate-title" className="bk-composer__title">
            {kind === 'bond' ? 'How much will you seal' : 'How much will you count in'}
          </h2>
          <Rule />
        </header>

        <form className="bk-composer__form bk-bondplate__form" onSubmit={submit}>
          <fieldset className="bk-field" disabled={stage !== 'draft'}>
            <legend className="bk-smallcaps">The sum, in AVAX</legend>
            <div className="bk-amount__field">
              <input
                id="bk-bond-amount"
                ref={amountRef}
                className="bk-amount__input"
                value={text}
                onChange={(event) => setTyped(event.target.value.replace(',', '.'))}
                inputMode="decimal"
                autoComplete="off"
                spellCheck={false}
                disabled={stage !== 'draft'}
                aria-describedby="bk-bond-amount-note"
                data-testid="bond-amount"
              />
              <span className="bk-amount__unit">AVAX</span>
            </div>
            <p id="bk-bond-amount-note" className="bk-amount__note">
              The contract will not take less than {money(MIN_BOND)} AVAX.
            </p>
          </fieldset>

          <dl className="bk-bondplate__facts">
            <div>
              <dt>{mode === 'chain' ? 'The wallet holds' : 'The demonstration trader holds'}</dt>
              <dd data-testid="bond-balance">
                {balance === null ? 'not read yet' : `${money(balance)} AVAX`}
              </dd>
            </div>
            {kind === 'coin' ? (
              <div>
                <dt>The bond stands at</dt>
                <dd>
                  {money(snapshot.bond)} AVAX
                  {raised !== null && !invalid ? (
                    <span className="bk-bondplate__sub">becomes {money(raised)} AVAX</span>
                  ) : null}
                </dd>
              </div>
            ) : null}
          </dl>

          {invalid ? (
            <p className="bk-composer__problem" data-testid="bond-refusal">
              {invalid}
            </p>
          ) : null}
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
              data-testid="bond-seal"
            >
              <span className="bk-plate__label">
                {kind === 'bond' ? 'Seal the bond' : 'Count it in'}
              </span>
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

/** "0.05" -> 50000000000000000n; anything else -> null. */
function parseAmount(input: string): bigint | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  try {
    return parseEther(trimmed);
  } catch {
    return null;
  }
}
