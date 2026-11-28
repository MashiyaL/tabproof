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
 * The centrepiece: two bodies on one serial laid side by side so both can be
 * read, the wax pressed into the seam below them, and the bond split in
 * public. The seal is the control that strikes the bond.
 */
export function Branding({ snapshot, equivocation, pending, onBrand }: Props) {
  const reported = equivocation.reported;
  const serial = equivocation.number;
  const proofA = equivocation.proofA;
  const proofB = equivocation.proofB;
  const supplierA = proofA?.voucher.supplier ?? equivocation.suppliers[0];
  const supplierB = proofB?.voucher.supplier ?? equivocation.suppliers[1];
  const merchant = snapshot.trader;
  const divided =
    equivocation.finderFee + equivocation.supplierAPaid + equivocation.supplierBPaid;

  return (
    <div className={`bk-brand${reported ? ' is-reported' : ''}`}>
      <header className="bk-page-head bk-page-head--brand">
        <p className="bk-page-head__house">
          <span className="bk-supplier-mark bk-supplier-mark--blood">
            <img src="/media/hall/supplier.webp" alt="" draggable={false} />
          </span>
          <span>caught in the book</span>
        </p>
        <h2 className="bk-page-head__title" id="bk-brand-title">
          The Branding
        </h2>
        <Rule />
        <p className="bk-notes__order">two bodies on one serial · the house does not argue</p>
      </header>

      <div className="bk-brand__stage">
        <div className="bk-brand__leaves">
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
        </div>

        <span className="bk-brand__scorch" aria-hidden="true" />
        <span className="bk-brand__smoke" aria-hidden="true" />

        <div className="bk-brand__press">
          <button
            type="button"
            className="bk-brand__seal"
            onClick={onBrand}
            disabled={reported || pending}
            aria-label={
              reported ? 'The bond is struck' : 'Brand the merchant: press the seal to strike the bond'
            }
            data-testid="brand-seal"
          >
            <Wax size={80} className="bk-brand__wax" />
          </button>
          {reported ? null : (
            <span className="bk-brand__press-words" data-testid="brand-seal-words">
              {pending ? 'the wax is hot' : 'press to brand'}
            </span>
          )}
        </div>
      </div>

      <p className="bk-brand__tag" data-testid="brand-tag">
        <span>Two notes, one number</span>
      </p>

      {reported ? null : (
        <p className="bk-brand__caption">
          {proofA ? money(proofA.voucher.amount) : 'One sum'} AVAX to {supplierName(supplierA)} and{' '}
          {proofB ? money(proofB.voucher.amount) : 'another'} AVAX to {supplierName(supplierB)}, both on
          serial {serialText(serial)} in the merchant&rsquo;s own hand.
        </p>
      )}

      {reported ? (
        <section className="bk-split" aria-label="The struck bond">
          <div className="bk-split__head">
            <p className="bk-smallcaps">The bond is struck</p>
            <p className="bk-split__sum">{money(divided)} AVAX divided</p>
            <Wax size={38} dimmed className="bk-split__seal" />
          </div>

          <ul className="bk-split__rows">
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
            <li className="bk-split__row bk-split__row--nothing" data-testid="payout-merchant">
              <span className="bk-split__who">
                <span className="bk-split__name">The merchant</span>
                <span className="bk-split__note">{shortAddress(merchant, 6, 4)}</span>
              </span>
              <span className="bk-split__nothing">nothing</span>
              <span className="bk-split__amount bk-split__amount--null">
                0 <span>AVAX</span>
              </span>
            </li>
          </ul>

          <p className="bk-split__foot">
            {finderShareBps() / 100} in the hundred to the finder, the rest halved between the
            bearers, the merchant struck to nothing.
          </p>
        </section>
      ) : (
        <p className="bk-brand__call">
          Press the seal to strike the bond: {finderShareBps() / 100} in the hundred to the finder, the
          rest split between the two bearers, the merchant keeping nothing.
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
      className={`bk-forged bk-forged--${side}${proof ? '' : ' is-absent'}`}
      aria-label={`${label}: ${supplierName(supplier)}, serial ${serialText(serial)}`}
    >
      <span className="bk-forged__ribbon" aria-hidden="true">
        {side.toUpperCase()}
      </span>
      <header className="bk-forged__head">
        <span className="bk-smallcaps">{label}</span>
        <span className="bk-forged__serial">{serialText(serial)}</span>
      </header>
      <p className="bk-forged__to">
        Pay to
        <strong>{supplierName(supplier)}</strong>
      </p>
      <p className="bk-forged__sum">
        {proof ? money(proof.voucher.amount) : '-'}
        <span>AVAX</span>
      </p>
      <p className="bk-forged__body">For goods received, against the bond.</p>
      <dl className="bk-forged__facts">
        <div>
          <dt>digest</dt>
          <dd>{shortDigest(digest)}</dd>
        </div>
      </dl>
      <p className="bk-forged__addr">{shortAddress(supplier, 8, 6)}</p>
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
    <li className="bk-split__row" data-testid={testId}>
      <span className="bk-split__who">
        <span className="bk-split__name">{name}</span>
        <span className="bk-split__note">
          {address} · {note}
        </span>
      </span>
      <span className="bk-coins" aria-hidden="true">
        {Array.from({ length: coins }, (_, index) => (
          <span
            key={index}
            className={`bk-coin bk-coin--${tone}`}
            style={{ '--bk-coin': index } as Vars}
          />
        ))}
      </span>
      <span className="bk-split__amount">
        {money(amount)} <span>AVAX</span>
      </span>
    </li>
  );
}
