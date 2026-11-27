import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';

import { Wax } from './ornaments';

/**
 * The rites of the house: the physical beats that carry a ledger action.
 *
 * A rite is only ever an overlay - the ledger has already reached its end
 * state before one starts, so every rite is safe to cut short. A click
 * anywhere resolves it at once (nothing is ever queued behind an animation),
 * and a reader who asked for reduced motion never sees one at all.
 */

export type RiteKind = 'bond' | 'write' | 'pay' | 'refuse' | 'brand' | 'collect';

/** How long each rite holds the screen before it is dismissed on its own. */
const HOLD: Record<RiteKind, number> = {
  bond: 2600,
  write: 1600,
  pay: 2100,
  refuse: 1700,
  brand: 6600,
  collect: 1900,
};

export interface Rite {
  kind: RiteKind;
  nonce: number;
  /** The note at the counter, when the rite carries one. */
  note?: string;
}

export function useRite(reduced: boolean) {
  const [rite, setRite] = useState<Rite | null>(null);
  const timer = useRef(0);
  const seq = useRef(0);

  const stop = useCallback(() => {
    window.clearTimeout(timer.current);
    setRite(null);
  }, []);

  const play = useCallback(
    (kind: RiteKind, note?: string) => {
      window.clearTimeout(timer.current);
      if (reduced) {
        setRite(null);
        return;
      }
      seq.current += 1;
      setRite({ kind, nonce: seq.current, note });
      timer.current = window.setTimeout(() => setRite(null), HOLD[kind]);
    },
    [reduced],
  );

  useEffect(() => () => window.clearTimeout(timer.current), []);

  // Any press ends the rite where it stands: the page is already true.
  useEffect(() => {
    if (!rite) return;
    const finish = () => stop();
    window.addEventListener('pointerdown', finish, { passive: true });
    return () => window.removeEventListener('pointerdown', finish);
  }, [rite, stop]);

  return { rite, play, stop };
}

interface Point {
  /** Centre of the thing the rite is aimed at, in viewport pixels. */
  x: number;
  y: number;
  w: number;
  h: number;
}

type Vars = CSSProperties & Record<`--${string}`, string | number>;

/** Where each rite lands: measured from the page itself, once it is laid out. */
const TARGET: Partial<Record<RiteKind, string>> = {
  bond: '.cr-merchant',
  pay: '.cr-counter',
  refuse: '.cr-counter',
  brand: '.cr-brand__stage',
  collect: '.cr-tally',
  write: '.cr-notes__list',
};

const FALLBACK_SELECTOR = '.cr-book';

export function Ceremony({ rite }: { rite: Rite | null }) {
  const [point, setPoint] = useState<Point | null>(null);

  useLayoutEffect(() => {
    if (!rite) {
      setPoint(null);
      return;
    }
    let frame = 0;
    let tries = 0;
    const measure = () => {
      const selector = TARGET[rite.kind] ?? FALLBACK_SELECTOR;
      const el = document.querySelector(selector) ?? document.querySelector(FALLBACK_SELECTOR);
      const rect = el?.getBoundingClientRect();
      if (rect && rect.width > 0) {
        setPoint({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, w: rect.width, h: rect.height });
        return;
      }
      if (tries++ < 4) frame = requestAnimationFrame(measure);
      else setPoint({ x: window.innerWidth / 2, y: window.innerHeight / 2, w: 320, h: 160 });
    };
    measure();
    return () => cancelAnimationFrame(frame);
  }, [rite]);

  if (!rite || !point) return null;

  const style: Vars = {
    '--rite-x': `${point.x}px`,
    '--rite-y': `${point.y}px`,
    '--rite-w': `${point.w}px`,
    '--rite-h': `${point.h}px`,
  };

  return (
    <div className={`cr-rite cr-rite--${rite.kind}`} style={style} key={rite.nonce} aria-hidden="true">
      {rite.kind === 'bond' ? <BondRite /> : null}
      {rite.kind === 'pay' || rite.kind === 'refuse' ? (
        <CounterRite kind={rite.kind} note={rite.note} />
      ) : null}
      {rite.kind === 'brand' ? <BrandRite /> : null}
      {rite.kind === 'collect' ? <CollectRite /> : null}
      {rite.kind === 'write' ? <span className="cr-rite__well" /> : null}
    </div>
  );
}

/** The bond: wax falls and presses, the strongbox drawer shuts. */
function BondRite() {
  return (
    <>
      <span className="cr-rite__seal">
        <Wax size={132} />
      </span>
      <span className="cr-rite__impact" />
      <div className="cr-rite__drawer">
        <img src="/media/crimson/chest.webp" alt="" draggable={false} />
        <span className="cr-rite__drawer-face">
          <span className="cr-rite__drawer-pull" />
        </span>
      </div>
      <p className="cr-rite__word">the bond is sealed</p>
    </>
  );
}

/** A note carried to the brass, stamped, and paid or refused. */
function CounterRite({ kind, note }: { kind: 'pay' | 'refuse'; note?: string }) {
  return (
    <>
      <div className={`cr-rite__slip cr-rite__slip--${kind}`}>
        <span className="cr-rite__slip-serial">{note ?? 'a note of hand'}</span>
        <span className="cr-rite__slip-rule" />
      </div>
      <div className={`cr-rite__stamp cr-rite__stamp--${kind}`}>
        <span>{kind === 'pay' ? 'paid' : 'refused'}</span>
      </div>
      <span className="cr-rite__coin" style={{ '--n': 0 } as Vars} />
      <span className="cr-rite__coin" style={{ '--n': 1 } as Vars} />
      <span className="cr-rite__coin" style={{ '--n': 2 } as Vars} />
      <p className="cr-rite__word">{kind === 'pay' ? 'counted out in coin' : 'torn from the book'}</p>
    </>
  );
}

/** The branding: the iron comes down, the paper scorches, the letters burn in. */
function BrandRite() {
  return (
    <>
      <span className="cr-rite__gutter" />
      <div className="cr-rite__iron">
        <span className="cr-rite__iron-handle" />
        <span className="cr-rite__iron-face">two notes, one number</span>
      </div>
      <span className="cr-rite__scorch" />
      {[0, 1, 2, 3, 4, 5, 6].map((n) => (
        <span key={n} className="cr-rite__ember" style={{ '--n': n } as Vars} />
      ))}
      <div className="cr-rite__puff" />
    </>
  );
}

/** The remainder: coin counted back across the counter. */
function CollectRite() {
  return (
    <>
      {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => (
        <span key={n} className="cr-rite__paid-coin" style={{ '--n': n } as Vars} />
      ))}
      <p className="cr-rite__word">counted back across the counter</p>
    </>
  );
}
