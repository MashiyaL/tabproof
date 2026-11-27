import { useEffect, useState } from 'react';

/** Respect the reader's motion preference; the CSS also resolves instantly. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  return reduced;
}

/** A coarse clock, only running while a countdown is on the page. */
export function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    if (!active) return;
    setNow(Math.floor(Date.now() / 1000));
    const id = window.setInterval(() => setNow(Math.floor(Date.now() / 1000)), 250);
    return () => window.clearInterval(id);
  }, [active]);

  return now;
}

/**
 * The room's light follows the reader a few percent, and the hall drifts a
 * little against the book when the page scrolls. Both are set as custom
 * properties on the root and written straight to the element, so no React
 * render is involved; the loop stops as soon as everything has settled.
 */
export function useHallLight(
  ref: { current: HTMLElement | null },
  reduced: boolean,
): void {
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    if (reduced) {
      root.style.setProperty('--cr-lamp-x', '50%');
      root.style.setProperty('--cr-lamp-y', '40%');
      root.style.setProperty('--cr-scroll', '0px');
      return;
    }

    let frame = 0;
    let x = 50;
    let y = 34;
    let tx = 50;
    let ty = 34;
    let scroll = window.scrollY;

    const paint = () => {
      frame = 0;
      x += (tx - x) * 0.07;
      y += (ty - y) * 0.07;
      root.style.setProperty('--cr-lamp-x', `${x.toFixed(2)}%`);
      root.style.setProperty('--cr-lamp-y', `${y.toFixed(2)}%`);
      root.style.setProperty('--cr-scroll', `${scroll.toFixed(1)}px`);
      const moving = Math.abs(tx - x) > 0.15 || Math.abs(ty - y) > 0.15;
      if (moving) frame = requestAnimationFrame(paint);
    };
    const wake = () => {
      if (!frame) frame = requestAnimationFrame(paint);
    };
    const onMove = (event: PointerEvent) => {
      tx = (event.clientX / window.innerWidth) * 100;
      ty = (event.clientY / window.innerHeight) * 100;
      wake();
    };
    const onScroll = () => {
      scroll = Math.min(window.scrollY, 720);
      wake();
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    wake();
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('scroll', onScroll);
    };
  }, [ref, reduced]);
}
