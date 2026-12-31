/** Remembers how far into the current song playback was, so a reload carries on from there. */
export interface PositionMemory {
  /** Seconds to start `itemId` from; 0 when it is a different song or nothing is remembered. */
  read(itemId: string): number;
  write(itemId: string, position: { seconds: number; duration: number }): void;
}

/** Too close to either end to be worth resuming: start again, or let it finish. */
const EDGE_SECONDS = 10;

/** PositionMemory in this browser's storage, one entry per party. Does nothing when storage is refused. */
export function storedPositions(
  code: string,
  storage: () => Pick<Storage, "getItem" | "setItem"> = () => localStorage,
): PositionMemory {
  const key = `bonfire:position:${code}`;
  return {
    read(itemId) {
      try {
        const saved = JSON.parse(storage().getItem(key) ?? "null") as {
          itemId?: unknown;
          seconds?: unknown;
        } | null;
        return saved?.itemId === itemId && typeof saved.seconds === "number"
          ? saved.seconds
          : 0;
      } catch {
        return 0;
      }
    },
    write(itemId, { seconds, duration }) {
      if (seconds < EDGE_SECONDS || seconds > duration - EDGE_SECONDS) return;
      try {
        storage().setItem(
          key,
          JSON.stringify({ itemId, seconds: Math.floor(seconds) }),
        );
      } catch {
        // Private browsing can refuse storage; the song then starts again after a reload.
      }
    },
  };
}

/** How often a playing song's position is sent to the server, so another screen can carry on from it. */
export const REPORT_EVERY_MS = 10_000;

/**
 * PositionMemory that carries on from the later of where the server says the song is (the last player's
 * report, counted on to when this browser last heard) and `local`, so music moved to a new screen carries
 * on from the same place, and an old view never sends a song back. Writes go to `local`
 * and, at most every REPORT_EVERY_MS while the song plays on as expected, to `report`; a jump, a pause or a
 * new song is reported at once.
 */
export function sharedPositions(
  local: PositionMemory,
  server: () => { itemId: string; seconds: number } | null,
  report: (itemId: string, seconds: number, duration: number) => void,
  now: () => number = Date.now,
): PositionMemory {
  let last: { itemId: string; seconds: number; at: number } | null = null;
  return {
    read(itemId) {
      const known = server();
      const here = local.read(itemId);
      return known && known.itemId === itemId
        ? Math.max(known.seconds, here)
        : here;
    },
    write(itemId, position) {
      local.write(itemId, position);
      const t = now();
      if (last && last.itemId === itemId) {
        const still = Math.abs(position.seconds - last.seconds) < 1;
        const elapsed = (t - last.at) / 1000;
        const onCourse =
          Math.abs(position.seconds - (last.seconds + elapsed)) < 3;
        if (still || (onCourse && t - last.at < REPORT_EVERY_MS)) return;
      }
      last = { itemId, seconds: position.seconds, at: t };
      report(itemId, position.seconds, position.duration);
    },
  };
}
