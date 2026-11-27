import type { CSSProperties } from 'react';

import { shortAddress } from '../../lib/format';
import type { EquivocationRecord, Hex, LedgerSnapshot, SignedVoucher } from '../../lib/types';
import { Rule, Wax } from './ornaments';
import { finderName, finderShareBps, money, serialText, shortDigest, supplierName } from './utils';

type Vars = CSSProperties & Record<`--${string}`, string | number>;

interface Props {
  snapshot: LedgerSnapshot;
  equivocation: EquivocationRecord;
  pending: boolean;
  onBrand: () => void;
}

/**
 * The centrepiece: two bodies on one serial, the wax slammed over both, and the
 * bond split in public. The seal is the control that strikes the bond.
 */
export function Branding({ snapshot, equivocation, pending, onBrand }: Props) {
  const reported = equivocation.reported;
  const serial = equivocation.number;
  const proofA = equivocation.proofA;
  const proofB = equivocation.proofB;
  const supplierA = proofA?.voucher.supplier ?? equivocation.suppliers[0];
  const supplierB = proofB?.voucher.supplier ?? equivocation.suppliers[1];
  const merchant = snapshot.trader;

  return (
    <div className={`cr-brand${reported ? ' is-reported' : ''}`}>
      <header className="cr-page-head cr-page-head--brand">
        <p className="cr-page-head__house">
          <span className="cr-supplier-mark cr-supplier-mark--blood">
            <img src="/media/crimson/supplier.webp" alt="" draggable={false} />
          </span>
          <span>caught in the book</span>
        </p>
        <h2 className="cr-page-head__title" id="cr-brand-title">
          The Branding
        </h2>
        <Rule />
        <p className="cr-notes__order">two bodies on one serial · the house does not argue</p>
      </header>

      <div className="cr-brand__stage">
        <ForgedNote
          side="a"
          label="the first note"
          serial={serial}
          supplier={supplierA}
          proof={proofA}
          digest={proofA?.digest ?? equivocation.voucherHashes?.[0] ?? null}
        />
        <ForgedNote
          side="b"
          label="the second note"
          serial={serial}
          supplier={supplierB}
          proof={proofB}
          digest={proofB?.digest ?? equivocation.voucherHashes?.[1] ?? null}
        />
        <span className="cr-brand__scorch" aria-hidden="true" />
        <span className="cr-brand__smoke" aria-hidden="true" />
        <button
          type="button"
          className="cr-brand__seal"
          onClick={onBrand}
          disabled={reported || pending}
          aria-label={
            reported
              ? 'The bond is struck'
              : 'Brand the merchant: press the seal to strike the bond'
          }
          data-testid="brand-seal"
        >
          <Wax size={186} className="cr-brand__wax" />
          <span className="cr-brand__press">
            {reported ? 'sealed and struck' : pending ? 'the wax is hot' : 'press to brand'}
          </span>
        </button>
      </div>

      <p className="cr-brand__tag" data-testid="brand-tag">
        <span>Two notes, one number</span>
      </p>

      <p className="cr-brand__caption">
        The merchant signed {proofA ? money(proofA.voucher.amount) : 'one sum'} AVAX to{' '}
        {supplierName(supplierA)} and {proofB ? money(proofB.voucher.amount) : 'another sum'} AVAX to{' '}
        {supplierName(supplierB)}, both on serial {serialText(serial)}. {merchant ? shortAddress(merchant, 6, 4) : 'The merchant'}{' '}
        keeps nothing.
      </p>

      {reported ? (
        <section className="cr-split" aria-label="The struck bond">
          <div className="cr-split__head">
            <div>
              <p className="cr-smallcaps">The bond is struck</p>
              <p className="cr-split__sum">
                {money(equivocation.finderFee + equivocation.supplierAPaid + equivocation.supplierBPaid)}{' '}
                AVAX divided
              </p>
            </div>
            <Wax size={46} dimmed className="cr-split__seal" />
          </div>

          <ul className="cr-split__rows">
            <PayoutRow
              name="The finder"
              note="who brought the two notes"
              address={finderName(equivocation.finder)}
              amount={equivocation.finderFee}
              coins={2}
              tone="finder"
              testId="payout-finder"
            />
            <PayoutRow
              name={supplierName(supplierA)}
              note="made whole from the split"
              address={shortAddress(supplierA, 6, 4)}
              amount={equivocation.supplierAPaid}
              coins={4}
              tone="supplier"
              testId="payout-supplier-a"
            />
            <PayoutRow
              name={supplierName(supplierB)}
              note={equivocation.supplierBPaid > 0n ? 'made whole from the split' : 'no separate share'}
              address={shortAddress(supplierB, 6, 4)}
              amount={equivocation.supplierBPaid}
              coins={equivocation.supplierBPaid > 0n ? 4 : 0}
              tone="supplier"
              testId="payout-supplier-b"
            />
            <li className="cr-split__row cr-split__row--nothing" data-testid="payout-merchant">
              <span className="cr-split__who">
                <span className="cr-split__name">The merchant</span>
                <span className="cr-split__note">{shortAddress(merchant, 6, 4)}</span>
              </span>
              <span className="cr-split__nothing">nothing</span>
              <span className="cr-split__amount cr-split__amount--null">
                0.0000 <span>AVAX</span>
              </span>
            </li>
          </ul>

          <p className="cr-split__foot">
            The finder takes {finderShareBps() / 100} in the hundred off the top; what remains is split
            between the two bearers. The merchant&rsquo;s share is struck to nothing.
          </p>
        </section>
      ) : (
        <p className="cr-brand__call">
          Press the seal to strike the bond. The finder takes {finderShareBps() / 100} in the hundred;
          the rest is split between the two bearers; the merchant keeps nothing.
        </p>
      )}
    </div>
  );
}

interface ForgedProps {
  side: 'a' | 'b';
  label: string;
  serial: number;
  supplier: Hex;
  proof: SignedVoucher | null;
  digest: Hex | null;
}

function ForgedNote({ side, label, serial, supplier, proof, digest }: ForgedProps) {
  return (
    <article
      className={`cr-forged cr-forged--${side}${proof ? '' : ' is-absent'}`}
      aria-label={`${label}: ${supplierName(supplier)}, serial ${serialText(serial)}`}
    >
      <span className="cr-forged__ribbon" aria-hidden="true">
        {side.toUpperCase()}
      </span>
      <header className="cr-forged__head">
        <span className="cr-smallcaps">{label}</span>
        <span className="cr-forged__serial">{serialText(serial)}</span>
      </header>
      <p className="cr-forged__to">
        Pay to <strong>{supplierName(supplier)}</strong>
      </p>
      <p className="cr-forged__addr">{shortAddress(supplier, 8, 6)}</p>
      <p className="cr-forged__sum">
        {proof ? money(proof.voucher.amount) : '-'}
        <span>AVAX</span>
      </p>
      <p className="cr-forged__body">
        For goods received, the house will pay this bearer against the bond.
      </p>
      <dl className="cr-forged__facts">
        <div>
          <dt>running</dt>
          <dd>{proof ? money(proof.voucher.runningTotal) : '-'}</dd>
        </div>
        <div>
          <dt>digest</dt>
          <dd>{shortDigest(digest)}</dd>
        </div>
      </dl>
    </article>
  );
}

interface PayoutProps {
  name: string;
  note: string;
  address: string;
  amount: bigint;
  coins: number;
  tone: 'finder' | 'supplier';
  testId: string;
}

function PayoutRow({ name, note, address, amount, coins, tone, testId }: PayoutProps) {
  return (
    <li className="cr-split__row" data-testid={testId}>
      <span className="cr-split__who">
        <span className="cr-split__name">{name}</span>
        <span className="cr-split__note">
          {address} · {note}
        </span>
      </span>
      <span className="cr-coins" aria-hidden="true">
        {Array.from({ length: coins }, (_, index) => (
          <span
            key={index}
            className={`cr-coin cr-coin--${tone}`}
            style={{ '--cr-coin': index } as Vars}
          />
        ))}
      </span>
      <span className="cr-split__amount">
        {money(amount)} <span>AVAX</span>
      </span>
    </li>
  );
}
