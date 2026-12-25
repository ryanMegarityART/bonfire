import { describe, expect, it } from "vitest";
import {
  readCookie,
  seatCookie,
  sessionSecret,
  signSeatToken,
  verifySeatToken,
} from "./seat-token";
import {
  generateRoomCode,
  normalizeRoomCode,
  ROOM_CODE_ALPHABET,
} from "@/lib/room-code";
import { seededRng } from "@/core/rng";

describe("seat tokens", () => {
  const NOW = 1_000_000;
  const token = signSeatToken("s3cret", "BCDFGH", "seat-1", NOW + 5000);

  it("verifies a token for its own room only", () => {
    expect(verifySeatToken("s3cret", "BCDFGH", token, NOW)).toBe("seat-1");
    expect(verifySeatToken("s3cret", "HJKMNP", token, NOW)).toBeNull();
  });

  it("rejects an expired token, and an edited expiry", () => {
    expect(verifySeatToken("s3cret", "BCDFGH", token, NOW + 5000)).toBeNull();
    expect(verifySeatToken("s3cret", "BCDFGH", token, NOW + 9999)).toBeNull();
    const extended = token.replace(`${NOW + 5000}`, `${NOW + 99_000_000}`);
    expect(verifySeatToken("s3cret", "BCDFGH", extended, NOW)).toBeNull();
  });

  it("rejects a wrong secret, tampering and junk", () => {
    expect(verifySeatToken("other", "BCDFGH", token, NOW)).toBeNull();
    expect(
      verifySeatToken(
        "s3cret",
        "BCDFGH",
        token.replace("seat-1", "seat-2"),
        NOW,
      ),
    ).toBeNull();
    expect(
      verifySeatToken("s3cret", "BCDFGH", "BCDFGH.seat-1", NOW),
    ).toBeNull();
    expect(verifySeatToken("s3cret", "BCDFGH", undefined, NOW)).toBeNull();
  });

  it("reads one cookie from a header and builds a safe Set-Cookie", () => {
    expect(
      readCookie("a=1; bonfire_seat_BCDFGH=tok.en; b=2", "bonfire_seat_BCDFGH"),
    ).toBe("tok.en");
    expect(readCookie(null, "x")).toBeUndefined();
    const cookie = seatCookie("BCDFGH", token, true);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/Secure/);
    expect(seatCookie("BCDFGH", token, false)).not.toMatch(/Secure/);
  });

  it("fails closed without a secret unless explicitly local", () => {
    const missing = /BONFIRE_SESSION_SECRET/;
    expect(() => sessionSecret({ NODE_ENV: "production" })).toThrow(missing);
    expect(() =>
      sessionSecret({ NODE_ENV: "development", VERCEL: "1" }),
    ).toThrow(missing);
    // Development must be set explicitly: an unset or other NODE_ENV off Vercel is not local.
    expect(() => sessionSecret({})).toThrow(missing);
    expect(() => sessionSecret({ NODE_ENV: "test" })).toThrow(missing);
    expect(sessionSecret({ NODE_ENV: "development" })).toBeTruthy();
    expect(
      sessionSecret({ NODE_ENV: "production", BONFIRE_DEV: "1" }),
    ).toBeTruthy();
    expect(
      sessionSecret({ NODE_ENV: "production", BONFIRE_SESSION_SECRET: "x" }),
    ).toBe("x");
  });
});

describe("room codes", () => {
  it("are 6 characters from the unambiguous alphabet", () => {
    const rng = seededRng(5);
    for (let i = 0; i < 200; i++) {
      const code = generateRoomCode(rng);
      expect(code).toHaveLength(6);
      for (const ch of code) expect(ROOM_CODE_ALPHABET).toContain(ch);
    }
  });

  it("normalises typed codes and rejects invalid ones", () => {
    expect(normalizeRoomCode(" bcdfgh ")).toBe("BCDFGH");
    expect(normalizeRoomCode("BCDF")).toBeNull();
    expect(normalizeRoomCode("ABCDE")).toBeNull(); // vowels are not in the alphabet
  });
});
