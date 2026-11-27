/** Small formatting helpers shared by the chooser and both app shells. */

/** Wei to a compact AVAX string: 1.2345 AVAX, never 9 decimal places of noise. */
export function formatAvax(wei: bigint, maxDecimals = 4): string {
  const negative = wei < 0n;
  const value = negative ? -wei : wei;
  const whole = value / 10n ** 18n;
  const fraction = value % 10n ** 18n;
  const fractionText = fraction.toString().padStart(18, '0').slice(0, maxDecimals).replace(/0+$/, '');
  const text = fractionText ? `${whole}.${fractionText}` : `${whole}`;
  return `${negative ? '-' : ''}${text}`;
}

export function formatEth(wei: bigint, maxDecimals = 4): string {
  return `${formatAvax(wei, maxDecimals)} AVAX`;
}

export function shortAddress(address: string | null | undefined, lead = 6, tail = 4): string {
  if (!address) return 'not connected';
  if (address.length <= lead + tail + 2) return address;
  return `${address.slice(0, lead)}...${address.slice(-tail)}`;
}

/** Unix seconds to a short UTC clock time, so screenshots are deterministic. */
export function formatTime(seconds: number): string {
  if (!seconds) return '--:--:--';
  const date = new Date(seconds * 1000);
  return `${date.toISOString().slice(11, 19)}Z`;
}

export function formatDuration(seconds: number): string {
  const abs = Math.max(0, Math.floor(seconds));
  if (abs < 60) return `${abs}s`;
  const minutes = Math.floor(abs / 60);
  const rest = abs % 60;
  if (minutes < 60) return rest ? `${minutes}m ${rest}s` : `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}m`;
}

/** 200 bps -> "2%". */
export function formatBps(bps: number): string {
  return `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 2)}%`;
}
