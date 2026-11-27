import type { CSSProperties } from 'react';

type Vars = CSSProperties & Record<`--${string}`, string | number>;

/**
 * The grace window rendered as a candle burning down. The wax and flame shrink
 * with the seconds left; when the window ends the flame goes out and a thread
 * of smoke rises, so the state is legible without a progress bar.
 */
export function Candle({ remaining, total }: { remaining: number; total: number }) {
  const alive = remaining > 0;
  const fraction = total > 0 ? Math.min(1, Math.max(0, remaining / total)) : 0;
  const level = alive ? 10 + 90 * fraction : 7;
  const style: Vars = { '--cr-candle-level': level };

  return (
    <div className={`cr-candle${alive ? '' : ' is-out'}`} style={style} aria-hidden="true">
      <span className="cr-candle__halo" />
      <div className="cr-candle__stand">
        <div className="cr-candle__wax">
          <span className="cr-candle__wick" />
          <span className="cr-candle__flame" />
        </div>
      </div>
      <div className="cr-candle__dish" />
      <svg className="cr-candle__smoke" viewBox="0 0 24 60" focusable="false">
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
