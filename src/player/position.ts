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
