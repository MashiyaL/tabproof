import { useCallback, useEffect, useRef, useState } from 'react';
import { parseEther } from 'viem';

import { DEMO_SUPPLIERS } from '../../lib/demoConfig';
import type { LedgerSnapshot, VoucherRecord } from '../../lib/types';

/**
 * Walk the book: one control that plays the five required behaviours in order,
 * driving the real ledger actions and therefore real EIP-712 signatures. There
 * is no scripted filmstrip here - every step signs, redeems or slashes for real,
 * and the panel narrates what the clerk just did.
 *
 * The walk is pausable and can be stopped at any step. A step that fails (say a
 * judge clicked the counter underneath it) ends the walk with the reason rather
 * than carrying on out of sync.
 */

export interface TourApi {
  snapshot: () => LedgerSnapshot;
  reset: () => Promise<void>;
  sealBond: () => Promise<void>;
  writeNote: (input: { supplier: `0x${string}`; amount: bigint; number?: number; runningTotal?: bigint }) => Promise<void>;
  present: (record: VoucherRecord) => Promise<void>;
  brand: () => Promise<void>;
  askClose: () => Promise<void>;
  collect: () => Promise<void>;
}

interface Beat {
  act: 1 | 2 | 3 | 4 | 5;
  say: string;
  run: (api: TourApi) => Promise<void>;
  /** Milliseconds to let the rite finish before the next line. */
  settle: number;
  /** Wait out the contract's close window before moving on. */
  grace?: boolean;
}

const BEATS: Beat[] = [
  {
    act: 1,
    say: 'A fresh page is laid down. The book is closed and the counter is open.',
    run: async (api) => {
      await api.reset();
    },
    settle: 900,
  },
  {
    act: 1,
    say: 'The merchant seals a bond of five AVAX. The strongbox takes it and the wax goes on.',
    run: async (api) => {
      await api.sealBond();
    },
    settle: 2800,
  },
  {
    act: 2,
    say: 'One AVAX to Supplier A. The merchant signs a note of hand and the ink dries.',
    run: async (api) => {
      const snapshot = api.snapshot();
      const supplier = DEMO_SUPPLIERS[0]!;
      const amount = parseEther('1');
      const number = nextSerial(snapshot);
      await api.writeNote({
        supplier: supplier.address,
        amount,
        number,
        runningTotal: snapshot.lastRunningTotal + amount,
      });
    },
    settle: 2000,
  },
  {
    act: 3,
    say: 'Supplier A presents the note at the counter. The teller stamps it PAID and counts coin.',
    run: async (api) => {
      const record = newestUnpaid(api.snapshot());
      if (record) await api.present(record);
    },
    settle: 2400,
  },
  {
    act: 4,
    say: 'Now the merchant signs a second note on the same serial: another bearer, another sum.',
    run: async (api) => {
      const snapshot = api.snapshot();
      const supplier = DEMO_SUPPLIERS[1]!;
      const amount = parseEther('1');
      await api.writeNote({
        supplier: supplier.address,
        amount,
        number: snapshot.lastNumber || nextSerial(snapshot) - 1,
        runningTotal: snapshot.lastRunningTotal + amount,
      });
    },
    settle: 2000,
  },
  {
    act: 4,
    say: 'Two bodies, one number. The iron comes down: the bond is struck and the split is counted.',
    run: async (api) => {
      await api.brand();
    },
    settle: 7200,
  },
  {
    act: 5,
    say: 'A book cannot be both struck and closed, so a fresh bond is sealed - and at once asked to close.',
    run: async (api) => {
      await api.sealBond();
    },
    settle: 2900,
  },
  {
    act: 5,
    say: 'The grace candle burns. For ten seconds any bearer may still present at the counter.',
    run: async (api) => {
      await api.askClose();
    },
    settle: 900,
    grace: true,
  },
  {
    act: 5,
    say: 'The candle is out and the clasp is unlocked. The remainder is counted back across the counter.',
    run: async (api) => {
      await api.collect();
    },
    settle: 2200,
  },
  {
    act: 5,
    say: 'The walk is done. Five acts, every one of them signed and on the record.',
    run: async () => undefined,
    settle: 0,
  },
];

function nextSerial(snapshot: LedgerSnapshot): number {
  const highest = snapshot.vouchers.reduce((best, record) => Math.max(best, record.voucher.number), 0);
  return Math.max(snapshot.lastNumber, highest) + 1;
}

function newestUnpaid(snapshot: LedgerSnapshot): VoucherRecord | null {
  const unpaid = snapshot.vouchers.filter((record) => record.status === 'signed');
  if (unpaid.length === 0) return null;
  return unpaid.reduce((best, record) => (record.voucher.number >= best.voucher.number ? record : best));
}

export interface TourState {
  running: boolean;
  paused: boolean;
  index: number;
  say: string;
  error: string | null;
  done: boolean;
  start: () => void;
  pause: () => void;
  resume: () => void;
  stop: () => void;
}

export function useTour(api: TourApi): TourState {
  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [index, setIndex] = useState(0);
  const [say, setSay] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const pausedRef = useRef(false);
  const stoppedRef = useRef(false);
  const apiRef = useRef(api);
  apiRef.current = api;

  useEffect(
    () => () => {
      stoppedRef.current = true;
    },
    [],
  );

  const start = useCallback(() => {
    if (running) return;
    stoppedRef.current = false;
    pausedRef.current = false;
    setPaused(false);
    setError(null);
    setDone(false);
    setRunning(true);
    setIndex(0);
    void (async () => {
      const sleep = async (ms: number) => {
        let left = ms;
        while (left > 0) {
          if (stoppedRef.current) return;
          await new Promise((resolve) => window.setTimeout(resolve, 60));
          if (!pausedRef.current) left -= 60;
        }
      };

      for (let i = 0; i < BEATS.length; i += 1) {
        if (stoppedRef.current) break;
        const beat = BEATS[i]!;
        setIndex(i + 1);
        setSay(beat.say);
        await sleep(900);
        if (stoppedRef.current) break;
        try {
          await beat.run(apiRef.current);
        } catch (reason) {
          if (stoppedRef.current) break;
          setError(reason instanceof Error ? reason.message : String(reason));
          setRunning(false);
          setPaused(false);
          return;
        }
        // The close window is a real wait: let the candle burn out.
        if (beat.grace) {
          while (!stoppedRef.current) {
            await sleep(300);
            const snapshot = apiRef.current.snapshot();
            const left = snapshot.closeRequestedAt + snapshot.closeGraceSeconds - Math.floor(Date.now() / 1000);
            if (snapshot.settled || left <= 0) break;
            setSay(`The candle burns: ${left} ${left === 1 ? 'second' : 'seconds'} for any bearer.`);
          }
        }
        await sleep(beat.settle);
      }
      if (stoppedRef.current) return;
      setDone(true);
      setRunning(false);
      setPaused(false);
    })();
  }, [running]);

  const pause = useCallback(() => {
    pausedRef.current = true;
    setPaused(true);
  }, []);

  const resume = useCallback(() => {
    pausedRef.current = false;
    setPaused(false);
  }, []);

  const stop = useCallback(() => {
    stoppedRef.current = true;
    pausedRef.current = false;
    setRunning(false);
    setPaused(false);
    setSay('');
  }, []);

  return { running, paused, index, say, error, done, start, pause, resume, stop };
}

/** The narration's last note number, so the panel can name the act in the book's words. */
export function actTitle(act: number): string {
  switch (act) {
    case 1:
      return 'sealing the bond';
    case 2:
      return 'a note of hand';
    case 3:
      return 'presented at the counter';
    case 4:
      return 'the branding';
    default:
      return 'closing the book';
  }
}

/** The act a one-based step belongs to, for the panel's heading. */
export function actFor(step: number): number {
  return BEATS[step - 1]?.act ?? 5;
}

export const TOUR_LENGTH = BEATS.length;
