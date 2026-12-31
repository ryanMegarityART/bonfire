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

/** "482193" as "482 193". */
export function spacedScreenCode(code: string): string {
  return code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code;
}
