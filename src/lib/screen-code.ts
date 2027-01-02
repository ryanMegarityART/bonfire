/** A TV's code as a phone has it; `key` is in the TV's QR code only, so it is absent when typed. */
export interface TvCode {
  /** Six digits. */
  code: string;
  key?: string;
}

/** A TV's six-digit code. */
const SIX_DIGITS = /^\d{6}$/;

/**
 * The TV code in what was typed ("482 193", "482-193") or scanned (a link ending in /link/482193); null
 * when there is none. A scanned link is only taken from this site's own /link/ path.
 */
export function screenCodeIn(text: string): string | null {
  const trimmed = text.trim();
  const fromLink = /\/link\/(\d{6})\/?(?:[?#].*)?$/.exec(trimmed);
  if (fromLink) return fromLink[1];
  const typed = trimmed.replace(/[\s-]/g, "");
  return SIX_DIGITS.test(typed) ? typed : null;
}

/** The TV's code and key in a scanned QR code; null when it is not a TV's. */
export function scannedTvCode(text: string): TvCode | null {
  const code = screenCodeIn(text);
  if (!code) return null;
  const key = /[?&]key=([\w-]+)/.exec(text)?.[1];
  return { code, key };
}

/** "482193" as "482 193". */
export function spacedScreenCode(code: string): string {
  return code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code;
}
