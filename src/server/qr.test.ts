import { describe, expect, it } from "vitest";
import { qrResponse } from "./qr";

const get = (path: string) =>
  qrResponse(
    new Request(`https://bonfire.test/api/qr?path=${encodeURIComponent(path)}`),
  );

describe("QR codes for the TV", () => {
  it("draws the join page and the link page of this site", async () => {
    for (const path of [
      "/room/KTBMRW",
      "/link/482193",
      "/link/482193?via=tv",
      "/link/482193?via=tv&key=abcDEF123_-45678",
    ]) {
      const response = await get(path);
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("image/svg+xml");
      expect(await response.text()).toMatch(/^<svg/);
    }
  });

  it("points nowhere else", async () => {
    for (const path of [
      "https://evil.test/",
      "//evil.test/room/KTBMRW",
      "/room/ktbmrw",
      "/room/AEIOUA",
      "/link/12345",
      "/host/KTBMRW",
      "",
    ])
      expect((await get(path)).status).toBe(404);
  });
});
