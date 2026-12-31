import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildTvScript, GENERATED } from "../../scripts/tv-script.mjs";

describe("the TV page's script", () => {
  it("is up to date with its sources (run `npm run build:tv`)", async () => {
    expect(readFileSync(GENERATED, "utf8")).toBe(await buildTvScript());
  });

  it("uses nothing an old TV browser lacks", () => {
    const script = readFileSync(GENERATED, "utf8");
    // Syntax esbuild should have lowered, and APIs newer than Chromium 53 that it cannot.
    for (const modern of [
      "?.",
      "??",
      "async ",
      "await ",
      "replaceChildren",
      "AbortSignal",
      "structuredClone",
      "Object.entries",
      "Object.values",
      "fromEntries",
      "padStart",
      "flatMap",
      ".at(",
      ".append(",
      "replaceAll",
      "globalThis",
      "AbortController",
    ])
      expect(script, modern).not.toContain(modern);
  });
});
