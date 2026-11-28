import type { CSSProperties } from 'react';

type Vars = CSSProperties & Record<`--${string}`, string | number>;

/**
 * The grace window rendered as a real candle burning down. Wax and flame are
 * derived from the true seconds left against the contract's grace length, so
 * the object is the countdown: it pools, shortens and gutters, and when the
 * window ends it is snuffed with a thread of smoke.
 */
export function Candle({ remaining, total }: { remaining: number; total: number }) {
  const alive = remaining > 0;
  const fraction = total > 0 ? Math.min(1, Math.max(0, remaining / total)) : 0;
  // Height in pixels of the wax column, and how heavy the flame sits on it.
  const level = alive ? 16 + 84 * fraction : 13;
  const flame = alive ? 0.58 + 0.42 * Math.min(1, fraction * 1.6) : 0;
  const pool = alive ? 1 - fraction : 1;
  const flicker = 0.95 + (1 - fraction) * -0.25 + 0.05;

  const style: Vars = {
    '--bk-candle-level': level,
    '--bk-candle-flame': flame,
    '--bk-candle-pool': pool.toFixed(2),
    '--bk-candle-flicker': `${flicker.toFixed(2)}s`,
    '--bk-candle-heat': (0.55 + 0.45 * fraction).toFixed(2),
  };

  return (
    <div className={`bk-candle${alive ? '' : ' is-out'}`} style={style} aria-hidden="true">
      <span className="bk-candle__halo" />
      <span className="bk-candle__dish" />
      <span className="bk-candle__stick" />
      <div className="bk-candle__wax">
        <span className="bk-candle__pool" />
        <span className="bk-candle__wick" />
        <span className="bk-candle__flame" />
      </div>
      <svg className="bk-candle__smoke" viewBox="0 0 24 60" focusable="false">
        <path
          d="M12 56c-7-9 5-13 1-21-3-6 3-10 2-16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}
