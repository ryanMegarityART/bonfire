/** Small pure helpers for the TV page, kept apart so they can be tested without a browser. */

export { spacedScreenCode } from "@/lib/screen-code";

/** A party code read out letter by letter, for screen readers. */
export function spelled(code: string): string {
  return code.split("").join(" ");
}

/** The keys a TV remote sends for its arrows, and what they mean for moving focus. */
const STEPS: Record<string, number> = {
  ArrowUp: -1,
  ArrowLeft: -1,
  ArrowDown: 1,
  ArrowRight: 1,
  // Old TV browsers name the keys without "Arrow".
  Up: -1,
  Left: -1,
  Down: 1,
  Right: 1,
};

/**
 * Which of `count` focusable things an arrow key moves to from `current` (-1 when none has focus), or
 * null when the key is no arrow. Stops at the ends rather than wrapping, as remotes are expected to.
 */
export function nextFocus(
  key: string,
  current: number,
  count: number,
): number | null {
  const step = STEPS[key];
  if (step === undefined || count === 0) return null;
  if (current < 0) return step > 0 ? 0 : count - 1;
  return Math.min(count - 1, Math.max(0, current + step));
}

/** Whether a key is the remote's OK (or a keyboard's Enter or space). */
export function isOk(key: string, keyCode: number): boolean {
  return key === "Enter" || key === " " || keyCode === 13 || keyCode === 32;
}

/** "1 guest", "3 guests". */
export function guests(count: number): string {
  return count === 1 ? "1 guest" : `${count} guests`;
}
