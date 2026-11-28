import type { CSSProperties } from 'react';

type Vars = CSSProperties & Record<`--${string}`, string | number>;

/** The house mark: a shield carrying the same eight-point impression as the wax. */
export function Crest({ className = '' }: { className?: string }) {
  return (
    <svg
      className={`bk-crest ${className}`}
      viewBox="0 0 64 72"
      role="presentation"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M32 4.5 58 13v20.5c0 15.4-11 27.4-26 33-15-5.6-26-17.6-26-33V13Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <path
        d="M32 10.5 52.5 17.6v16c0 12.4-8.8 22.1-20.5 27.1-11.7-5-20.5-14.7-20.5-27.1v-16Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="0.8"
        opacity="0.65"
      />
      <circle cx="32" cy="35" r="10.2" fill="none" stroke="currentColor" strokeWidth="1.1" />
      <circle cx="32" cy="35" r="3.1" fill="none" stroke="currentColor" strokeWidth="1" />
      <path
        d="m32 21.8 2.4 6.7 6.4-2.9-2.9 6.4 6.7 3-6.7 3 2.9 6.4-6.4-2.9-2.4 6.7-2.4-6.7-6.4 2.9 2.9-6.4-6.7-3 6.7-3-2.9-6.4 6.4 2.9Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="0.9"
      />
    </svg>
  );
}

/** An engraved double rule with a diamond at its heart. */
export function Rule({ wide = false }: { wide?: boolean }) {
  return (
    <div className={`bk-rule${wide ? ' bk-rule--wide' : ''}`} aria-hidden="true">
      <span />
    </div>
  );
}

/** A brass chain ending in a clasp, hung in the book's outer margin. The
 *  clasp swings open once the grace candle is out and the bond may be taken. */
export function ChainClasp({ open = false }: { open?: boolean }) {
  return (
    <svg
      className={`bk-chain${open ? ' is-open' : ''}`}
      viewBox="0 0 58 248"
      role="presentation"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="bk-chain-brass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#d8b877" />
          <stop offset="45%" stopColor="#a88243" />
          <stop offset="100%" stopColor="#5c4521" />
        </linearGradient>
      </defs>
      <g fill="none" stroke="url(#bk-chain-brass)" strokeWidth="2.6">
        <ellipse cx="30" cy="16" rx="8" ry="12" transform="rotate(14 30 16)" />
        <ellipse cx="30" cy="41" rx="8" ry="12" transform="rotate(-12 30 41)" />
        <ellipse cx="30" cy="66" rx="8" ry="12" transform="rotate(12 30 66)" />
        <ellipse cx="30" cy="91" rx="8" ry="12" transform="rotate(-10 30 91)" />
        <ellipse cx="30" cy="116" rx="8" ry="12" transform="rotate(10 30 116)" />
        <ellipse cx="30" cy="141" rx="8" ry="12" transform="rotate(-10 30 141)" />
        <ellipse cx="30" cy="166" rx="8" ry="12" transform="rotate(8 30 166)" />
        <path d="M30 178v18" strokeWidth="2.2" />
      </g>
      <g>
        <rect
          x="12"
          y="194"
          width="36"
          height="42"
          rx="4"
          fill="url(#bk-chain-brass)"
          stroke="#42311a"
          strokeWidth="1.2"
        />
        <rect x="15.5" y="198" width="29" height="34" rx="2.4" fill="none" stroke="#4d381c" strokeWidth="0.9" />
        <circle cx="30" cy="211" r="4.6" fill="#241708" />
        <path d="M30 215v10" stroke="#241708" strokeWidth="3.4" strokeLinecap="round" />
        <path d="M15.5 200.5h29" stroke="#e1c48a" strokeWidth="0.7" opacity="0.55" />
      </g>
    </svg>
  );
}

/** The little brass padlock that seals the remainder shut. */
export function Padlock({ className = '' }: { className?: string }) {
  return (
    <svg
      className={`bk-padlock ${className}`}
      viewBox="0 0 18 20"
      role="presentation"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M5 8V6a4 4 0 0 1 8 0v2"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <rect x="2.4" y="8" width="13.2" height="10" rx="1.6" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <circle cx="9" cy="12.4" r="1.55" fill="currentColor" />
      <path d="M9 13.4v2.3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

/** The same wax the house uses everywhere, pressed into an uneven rim. */
export function Wax({
  size = 96,
  className = '',
  dimmed = false,
}: {
  size?: number;
  className?: string;
  dimmed?: boolean;
}) {
  const style: Vars = { '--bk-wax-size': `${size}px` };
  return (
    <span
      className={`bk-wax${dimmed ? ' bk-wax--dim' : ''}${className ? ` ${className}` : ''}`}
      style={style}
      aria-hidden="true"
    >
      <span className="bk-wax__blob" />
    </span>
  );
}
