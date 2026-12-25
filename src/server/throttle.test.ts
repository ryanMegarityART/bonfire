import { describe, expect, it } from "vitest";
import { clientKey, createThrottle } from "./throttle";

describe("throttle", () => {
  it("allows `limit` hits per window per key, then recovers", () => {
    let now = 0;
    const throttle = createThrottle({
      limit: 2,
      windowMs: 1000,
      now: () => now,
    });
    expect(throttle.allow("a")).toBe(true);
    expect(throttle.allow("a")).toBe(true);
    expect(throttle.allow("a")).toBe(false);
    expect(throttle.allow("b")).toBe(true);
    now = 1001;
    expect(throttle.allow("a")).toBe(true);
  });

  it("prefers Vercel's own headers, which a caller cannot spoof", () => {
    const headers = (h: Record<string, string>) =>
      new Request("http://x", { headers: h });
    expect(
      clientKey(
        headers({
          "x-vercel-forwarded-for": "1.1.1.1",
          "x-real-ip": "2.2.2.2",
          "x-forwarded-for": "9.9.9.9",
        }),
      ),
    ).toBe("1.1.1.1");
    expect(
      clientKey(
        headers({ "x-real-ip": "2.2.2.2", "x-forwarded-for": "9.9.9.9" }),
      ),
    ).toBe("2.2.2.2");
  });

  it("falls back to the last x-forwarded-for hop, ignoring client-supplied entries", () => {
    const request = new Request("http://x", {
      headers: { "x-forwarded-for": "6.6.6.6, 5.6.7.8" },
    });
    expect(clientKey(request)).toBe("5.6.7.8");
    expect(clientKey(new Request("http://x"))).toBeNull();
  });
});
