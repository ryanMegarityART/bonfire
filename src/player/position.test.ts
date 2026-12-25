import { expect, it } from "vitest";
import { storedPositions } from "./position";

function memory() {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  };
}

it("remembers the position of one song", () => {
  const storage = memory();
  const positions = storedPositions("BCDFGH", () => storage);
  positions.write("a", { seconds: 61.7, duration: 200 });
  expect(positions.read("a")).toBe(61);
  expect(positions.read("b")).toBe(0);
  expect(storedPositions("HJKMNP", () => storage).read("a")).toBe(0);
});

it("does not bother near either end of a song", () => {
  const positions = storedPositions("BCDFGH", memory);
  const storage = memory();
  const kept = storedPositions("BCDFGH", () => storage);
  kept.write("a", { seconds: 4, duration: 200 });
  kept.write("a", { seconds: 195, duration: 200 });
  expect(kept.read("a")).toBe(0);
  expect(positions.read("a")).toBe(0);
});

it("starts from the beginning when storage is refused or holds junk", () => {
  const refused = storedPositions("BCDFGH", () => {
    throw new Error("denied");
  });
  refused.write("a", { seconds: 50, duration: 200 });
  expect(refused.read("a")).toBe(0);
  const junk = { getItem: () => "{oops", setItem: () => {} };
  expect(storedPositions("BCDFGH", () => junk).read("a")).toBe(0);
});
