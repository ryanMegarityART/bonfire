/** A source of uniform random numbers in [0, 1); injected so the engine stays pure and tests are repeatable. */
export interface Rng {
  next(): number;
}

/** Random integer in [0, max). */
export function randomInt(rng: Rng, max: number): number {
  return Math.floor(rng.next() * max);
}

/** Returns a shuffled copy of `items` (Fisher–Yates). */
export function shuffle<T>(rng: Rng, items: readonly T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInt(rng, i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** Deterministic Rng (mulberry32) for tests and simulations. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return {
    next() {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
  };
}
