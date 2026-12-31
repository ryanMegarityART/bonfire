import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  expect,
  test,
  type Browser,
  type Locator,
  type Page,
} from "@playwright/test";
import { endSong, fakeYouTubeIn } from "../../e2e/fake-youtube";
import { coverSvg } from "./covers";
import { averageColour, renderAll } from "./render";
import { STORY, type ShotKey } from "./story";
import type {
  Device,
  Enter,
  Move,
  Point,
  Rect,
  Shot,
  Timeline,
} from "./timeline";

/*
 * Part one of `npm run video`: a real party, played by three browsers (a TV and two phones) against the
 * dev server with YouTube faked. Each step is photographed; story.ts says when each photo is shown.
 * Part two (render.ts) turns the photos into the videos.
 */

const OUT = path.resolve(__dirname, "../../video-out");
const CAPTURE = path.join(OUT, "capture");

/** The made-up songs (see src/server/youtube/fake.ts): three already queued, one a friend adds. */
const [FIRST, SECOND, THIRD, ADDED] = [
  "bfDemoSong1",
  "bfDemoSong2",
  "bfDemoSong3",
  "bfDemoSong4",
];

const TV = {
  viewport: { width: 1920, height: 1080 },
  isMobile: false,
  hasTouch: false,
  deviceScaleFactor: 1,
};
/** A typical phone; twice its CSS pixels, so text stays sharp when the phone is shown large. */
const PHONE = {
  viewport: { width: 412, height: 915 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 2,
  userAgent:
    "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36",
};

async function newPage(browser: Browser, options: object): Promise<Page> {
  const context = await browser.newContext({
    ...options,
    reducedMotion: "reduce",
  });
  await fakeYouTubeIn(context);
  // Made-up covers in place of YouTube's thumbnails, and the same cover where the video would play.
  await context.route("https://i.ytimg.com/vi/**", (route) => {
    const id = new URL(route.request().url()).pathname.split("/")[2] ?? "";
    return route.fulfill({
      contentType: "image/svg+xml",
      body: coverSvg(id),
    });
  });
  const covers = Object.fromEntries(
    [FIRST, SECOND, THIRD, ADDED].map((id) => [
      id,
      `data:image/svg+xml,${encodeURIComponent(coverSvg(id, 1280, 720))}`,
    ]),
  );
  await context.addInitScript((covers: Record<string, string>) => {
    // The video itself is not offered inside the video.
    localStorage.setItem("bonfire:how-it-works-offered", "1");
    // Next's development badge is not part of the app.
    document.addEventListener("DOMContentLoaded", () => {
      const style = document.createElement("style");
      style.textContent = "nextjs-portal{display:none!important}";
      document.head.appendChild(style);
    });
    window.fakePlayerPaint = (element, id) => {
      element.innerHTML = "";
      element.style.background = "#000";
      if (!id || !covers[id]) return;
      const img = document.createElement("img");
      img.src = covers[id];
      img.alt = "";
      img.style.cssText =
        "width:100%;height:100%;object-fit:cover;display:block";
      element.appendChild(img);
    };
  }, covers);
  return context.newPage();
}

/** The stills, with what the capture measured: where the TV's picture is, for the light it casts. */
const shots: (Shot & { glowRect?: Rect })[] = [];

/** The address people type, shown where the dev server's own (localhost and a port) would be. */
const ADDRESS = "bonfire-one-taupe.vercel.app";

/** How far down each screen was scrolled at its last photo, in CSS pixels. */
const lastScroll: Partial<Record<Device, number>> = {};

/** Photographs `page` as the still STORY places under `key`. */
async function snap(
  key: ShotKey,
  page: Page,
  extra: { tap?: Point; scan?: string } = {},
) {
  const story: { device: Device; at: number; enter?: Enter } = STORY.shots[key];
  const { device, at, enter } = story;
  const image = `${key}.png`;
  // Let fonts, images and the last transition settle.
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  // Capture only: the address the app shows is the real one, not the dev server's.
  await page.evaluate(
    ([from, to]) => {
      const walk = document.createTreeWalker(
        document.body,
        NodeFilter.SHOW_TEXT,
      );
      for (let n = walk.nextNode(); n; n = walk.nextNode())
        if (n.nodeValue?.includes(from))
          n.nodeValue = n.nodeValue.split(from).join(to);
    },
    [new URL(page.url()).host, ADDRESS] as const,
  );
  await page.screenshot({ path: path.join(CAPTURE, image) });
  const scrollY = await page.evaluate(() => window.scrollY);
  const { height } = page.viewportSize()!;
  const shot: Shot & { glowRect?: Rect } = {
    key,
    device,
    at,
    image,
    enter,
    ...extra,
  };
  if (enter === "scroll")
    shot.scroll = (scrollY - (lastScroll[device] ?? 0)) / height;
  lastScroll[device] = scrollY;
  if (device === "tv") {
    const player = page.locator("#player img");
    if (await player.isVisible()) shot.glowRect = await rectOf(page, player);
  }
  shots.push(shot);
  return shot;
}

/** A black screen: a phone not in use yet. */
function snapOff(key: ShotKey, scan?: string) {
  const story: { device: Device; at: number; enter?: Enter } = STORY.shots[key];
  shots.push({
    key,
    device: story.device,
    at: story.at,
    enter: story.enter,
    image: "off.png",
    scan,
  });
}

/** Where `target` is on its page, as fractions of the screen. */
async function rectOf(page: Page, target: Locator): Promise<Rect> {
  const box = (await target.boundingBox())!;
  const { width, height } = page.viewportSize()!;
  return {
    x: box.x / width,
    y: box.y / height,
    w: box.width / width,
    h: box.height / height,
  };
}

/** Each row of a list: its song's title and where it is. */
async function rowsOf(
  page: Page,
  rows: Locator,
  title: (row: Locator) => Locator,
) {
  const out: { label: string; rect: Rect }[] = [];
  for (const row of await rows.all())
    out.push({
      label: ((await title(row).first().textContent()) ?? "").trim(),
      rect: await rectOf(page, row),
    });
  return out;
}

/** The rows of `after` that moved since `before`, matched by title. */
function movesBetween(
  before: { label: string; rect: Rect }[],
  after: { label: string; rect: Rect }[],
): Move[] {
  return after.flatMap((row) => {
    const was = before.find((b) => b.label === row.label);
    return was ? [{ label: row.label, from: was.rect, to: row.rect }] : [];
  });
}

/** The middle of `target`, as fractions of the screen, for the finger in the video. */
async function where(page: Page, target: Locator): Promise<Point> {
  await target.scrollIntoViewIfNeeded();
  const box = (await target.boundingBox())!;
  const { width, height } = page.viewportSize()!;
  return {
    x: (box.x + box.width / 2) / width,
    y: (box.y + box.height / 2) / height,
  };
}

/** Photographs a QR code on the TV, for a phone's camera to point at. */
async function qrOf(page: Page, selector: string, name: string) {
  await page.locator(selector).screenshot({ path: path.join(CAPTURE, name) });
  return name;
}

/** The phone's queue rows, top first. */
const queueRows = (page: Page) =>
  page.getByRole("region", { name: "Up next" }).getByRole("listitem");

test("make the how-to video", async ({ browser }) => {
  // VIDEO_RENDER_ONLY=1: film the stills from the last run again, e.g. after changing story.ts timings.
  if (process.env.VIDEO_RENDER_ONLY === "1") {
    const last = JSON.parse(
      readFileSync(path.join(CAPTURE, "timeline.json"), "utf8"),
    ) as Timeline;
    return renderAll(
      browser,
      {
        ...last,
        shots: last.shots
          .map((s) => {
            const story: { at: number; enter?: Enter } =
              STORY.shots[s.key as ShotKey];
            return { ...s, at: story.at, enter: story.enter };
          })
          .sort((a, b) => a.at - b.at),
        duration: STORY.duration,
        captions: STORY.captions,
        focus: STORY.focus,
        camera: STORY.camera,
      },
      CAPTURE,
      OUT,
    );
  }
  rmSync(CAPTURE, { recursive: true, force: true });
  mkdirSync(CAPTURE, { recursive: true });
  const black = await browser.newPage({
    viewport: PHONE.viewport,
    deviceScaleFactor: 2,
  });
  await black.setContent(
    "<body style='margin:0;background:#000;height:100vh'></body>",
  );
  await black.screenshot({ path: path.join(CAPTURE, "off.png") });
  await black.close();

  // 1. The TV shows a code; the host scans it and starts a party there.
  const tv = await newPage(browser, TV);
  await tv.goto("/tv");
  await expect(tv.getByText("Waiting for the host’s phone…")).toBeVisible();
  await expect(tv.locator("#pair-qr")).toHaveAttribute("src", /./);
  await snap("tvCode", tv);
  const pairQr = await qrOf(tv, "#pair-qr", "scan-tv-code.png");
  const tvCode = ((await tv.locator("#pair-code").textContent()) ?? "").replace(
    /\s/g,
    "",
  );

  const host = await newPage(browser, PHONE);
  const guest = await newPage(browser, PHONE);
  snapOff("hostOff");
  snapOff("guestOff");
  snapOff("hostScan", pairQr);

  // Where the TV's QR code leads (src/tv/client.ts).
  await host.goto(`/link/${tvCode}?via=tv`);
  const startHere = host.getByRole("button", { name: "Start a party" });
  await expect(startHere).toBeVisible();
  await snap("hostLink", host);
  const startTap = await where(host, startHere);
  await startHere.click();
  await host.waitForURL(/\/host\/[A-Z]{6}$/);
  const party = host.url().split("/").at(-1)!;
  await expect(
    host.getByRole("heading", { name: "Playing on the TV" }),
  ).toBeVisible();
  await snap("hostRemote", host, { tap: startTap });
  await expect(tv.locator("#join-code")).toHaveText(party);
  await expect(tv.locator("#join-qr")).toHaveAttribute("src", /./);
  await snap("tvReady", tv);

  // Off camera: friends who came earlier queue three songs, and the host starts the music.
  const early = await newPage(browser, PHONE);
  await early.goto(`/room/${party}`);
  await early.getByRole("button", { name: "Join the party" }).click();
  for (const id of [FIRST, SECOND, THIRD]) {
    await early
      .getByLabel(/paste its YouTube link/)
      .fill(`https://youtu.be/${id}`);
    await early.getByRole("button", { name: "Add song" }).click();
    await expect(early.getByText("Added to the queue.")).toBeVisible();
  }
  const startMusic = host.getByRole("button", { name: "Start the music" });
  await expect(startMusic).toBeVisible();
  await snap("hostQueued", host);
  const musicTap = await where(host, startMusic);
  await startMusic.click();
  await expect(startMusic).toBeHidden();
  await snap("hostPlaying", host, { tap: musicTap });
  await expect(tv.locator("#now-title")).toHaveText("Lanterns on the Water");
  await snap("tvPlaying", tv);

  // 2. A friend scans the TV, joins and adds a song.
  const joinQr = await qrOf(tv, "#join-qr", "scan-tv-join.png");
  snapOff("guestScan", joinQr);
  await guest.goto(`/room/${party}`);
  const join = guest.getByRole("button", { name: "Join the party" });
  await expect(join).toBeVisible();
  await snap("guestJoin", guest);
  const joinTap = await where(guest, join);
  await join.click();
  await expect(guest.getByRole("heading", { name: "Up next" })).toBeVisible();
  await snap("guestRoom", guest, { tap: joinTap });

  const link = guest.getByLabel(/paste its YouTube link/);
  await link.fill(`https://youtu.be/${ADDED}`);
  await snap("guestPasted", guest, { tap: await where(guest, link) });
  const add = guest.getByRole("button", { name: "Add song" });
  const addTap = await where(guest, add);
  await add.click();
  await expect(guest.getByText("Added to the queue.")).toBeVisible();
  await snap("guestAdded", guest, { tap: addTap });
  await expect(tv.locator("#queue")).toContainText("Midnight Bicycle");
  await snap("tvAdded", tv);

  // 3. The friend votes their song up, and it goes to the top of the queue.
  const voteUp = guest.getByRole("button", {
    name: "Vote Midnight Bicycle up",
  });
  await voteUp.scrollIntoViewIfNeeded();
  await snap("guestQueue", guest);
  const phoneTitle = (row: Locator) => row.locator("p, span").first();
  const tvTitle = (row: Locator) => row.locator(".song");
  const guestBefore = await rowsOf(guest, queueRows(guest), phoneTitle);
  const tvBefore = await rowsOf(tv, tv.locator("#queue li"), tvTitle);
  const voteTap = await where(guest, voteUp);
  await voteUp.click();
  await expect(queueRows(guest).first()).toContainText("Midnight Bicycle");
  const voted = await snap("guestVoted", guest, { tap: voteTap });
  voted.moves = movesBetween(
    guestBefore,
    await rowsOf(guest, queueRows(guest), phoneTitle),
  );
  await expect(tv.locator("#queue li").first()).toContainText(
    "Midnight Bicycle",
  );
  const tvVoted = await snap("tvVoted", tv);
  tvVoted.moves = movesBetween(
    tvBefore,
    await rowsOf(tv, tv.locator("#queue li"), tvTitle),
  );

  // 4. The song on the TV ends, and the voted song plays next, everywhere.
  await endSong(tv);
  await expect(tv.locator("#now-title")).toHaveText("Midnight Bicycle");
  await snap("tvNext", tv);
  await expect(
    guest.getByRole("region", { name: "Now playing" }),
  ).toContainText("Midnight Bicycle");
  await guest.evaluate(() => window.scrollTo(0, 0));
  await snap("guestNext", guest);
  await expect(host.getByText("Midnight Bicycle").first()).toBeVisible();
  await snap("hostNext", host);

  for (const shot of shots)
    if (shot.glowRect)
      shot.glow = averageColour(path.join(CAPTURE, shot.image), shot.glowRect);
  const timeline: Timeline = {
    duration: STORY.duration,
    shots: shots.sort((a, b) => a.at - b.at),
    captions: STORY.captions,
    focus: STORY.focus,
    camera: STORY.camera,
  };
  writeFileSync(
    path.join(CAPTURE, "timeline.json"),
    JSON.stringify(timeline, null, 2),
  );

  // Part two: the videos, stills and per-screen recordings.
  if (process.env.VIDEO_CAPTURE_ONLY !== "1")
    await renderAll(browser, timeline, CAPTURE, OUT);
});
