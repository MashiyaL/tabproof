import { useEffect, useRef, useState } from 'react';

import { runtimeConfig } from '../../lib/chain';
import deployments from '../../lib/deployments.json';
import { shortAddress } from '../../lib/format';
import { Crest, Rule } from './ornaments';
import type { LedgerMode } from './utils';

interface DeploymentNote {
  address?: string;
  deployedAt?: number;
  txHash?: string;
  transactionHash?: string;
}

const RECORDS = deployments as unknown as Record<string, DeploymentNote>;

/**
 * The house notice, as a banking hall keeps one: a brass plaque on the wall,
 * and the full sheet behind it - network, contract, deployment record and the
 * one sentence about why a supplier can check the bond alone.
 *
 * Every value comes from the deployment record the rest of the app uses. With
 * no address it says "not yet sealed" rather than showing an error, because
 * nothing is deployed until the event.
 */
export function Notice({ mode }: { mode: LedgerMode }) {
  const [open, setOpen] = useState(false);
  const config = runtimeConfig();
  const address = config.contractAddress;

  return (
    <>
      <button
        type="button"
        className="bk-noticeboard"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        data-testid="notice-plaque"
      >
        <span className="bk-noticeboard__frame">
          <span className="bk-noticeboard__head">The house notice</span>
          <span className="bk-noticeboard__net">{config.chain.name}</span>
          <span className="bk-noticeboard__addr">
            {address ? shortAddress(address, 8, 6) : 'not yet sealed'}
          </span>
          <span className="bk-noticeboard__cta">read the bond yourself</span>
        </span>
      </button>

      {open ? <NoticeSheet mode={mode} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function NoticeSheet({ mode, onClose }: { mode: LedgerMode; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const config = runtimeConfig();
  const record = RECORDS[String(config.chainId)];
  const address = config.contractAddress;
  const sealedAt = record?.deployedAt ? new Date(record.deployedAt * 1000) : null;
  const tx = record?.txHash ?? record?.transactionHash ?? null;
  const explorer = config.chain.explorerUrl;

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !sheetRef.current) return;
      const focusable = sheetRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
      );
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

  return (
    <div
      className="bk-noticeboard__veil"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={sheetRef}
        className="bk-noticeboard__sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="bk-noticeboard-title"
        data-testid="notice-sheet"
      >
        <span className="bk-noticeboard__rivet bk-noticeboard__rivet--tl" aria-hidden="true" />
        <span className="bk-noticeboard__rivet bk-noticeboard__rivet--tr" aria-hidden="true" />
        <span className="bk-noticeboard__rivet bk-noticeboard__rivet--bl" aria-hidden="true" />
        <span className="bk-noticeboard__rivet bk-noticeboard__rivet--br" aria-hidden="true" />
        <button
          ref={closeRef}
          type="button"
          className="bk-noticeboard__close"
          onClick={onClose}
          aria-label="Take the notice down"
        >
          close
        </button>

        <header className="bk-noticeboard__title">
          <span className="bk-noticeboard__crest">
            <Crest />
          </span>
          <div>
            <p className="bk-smallcaps">Posted by the house</p>
            <h2 id="bk-noticeboard-title">Notice to Bearers</h2>
          </div>
        </header>
        <Rule wide />

        <dl className="bk-noticeboard__fields">
          <div>
            <dt>The network</dt>
            <dd>{config.chain.name}</dd>
          </div>
          <div>
            <dt>The contract</dt>
            <dd className="bk-mono" data-testid="notice-contract">
              {address ?? 'not yet sealed'}
            </dd>
          </div>
          <div>
            <dt>The deployment</dt>
            <dd>
              {sealedAt
                ? `entered in the record on ${sealedAt.toISOString().slice(0, 10)}`
                : 'not yet sealed'}
            </dd>
          </div>
          <div>
            <dt>The transaction</dt>
            <dd className="bk-mono" data-testid="notice-tx">
              {tx ?? 'the record holds no hash yet'}
            </dd>
          </div>
        </dl>

        {address && explorer ? (
          <p className="bk-noticeboard__link">
            <a
              href={`${explorer}/address/${address}`}
              target="_blank"
              rel="noreferrer"
              data-testid="notice-explorer"
            >
              read the account on the explorer
            </a>
          </p>
        ) : null}

        <p className="bk-noticeboard__creed">
          A supplier who trusts nobody can still be paid: the bond, every serial and every payout
          stand at this address on a public chain, so the book is proof, not a promise.
        </p>

        <footer className="bk-noticeboard__foot">
          <span>{mode === 'demo' ? 'this evening: a demonstration book' : 'this evening: the live book'}</span>
          <span>no clerk&rsquo;s word is needed</span>
        </footer>
      </div>
    </div>
  );
}
