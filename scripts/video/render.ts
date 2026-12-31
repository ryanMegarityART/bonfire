import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import type { Browser, Page } from "@playwright/test";
import { STORY } from "./story";
import { applyFrame, SIZES, stageHtml, type Layout } from "./stage";
import {
  captionsVtt,
  checkTimeline,
  DEVICES,
  frameAt,
  frameTimes,
  type Device,
  type Frame,
  type Timeline,
} from "./timeline";

/*
 * Part two of `npm run video`: films the stage page frame by frame and encodes the results.
 *   public/video/how-it-works-{wide,tall}.{mp4,webm,jpg}  the how-to video in both shapes, with posters
 *   public/video/how-it-works.vtt                         its captions as text
 *   public/video/bonfire-loop.{mp4,webm,jpg}              a short silent loop for elsewhere (a portfolio)
 *   docs/video/stills.jpg                                 a sheet of stills for review
 *   video-out/screens/{tv,host,guest}.mp4, timeline.json  each screen alone, for the 3D scene (docs/video.md)
 */

const ROOT = path.resolve(__dirname, "../..");
const PUBLIC = path.join(ROOT, "public/video");
const FPS = 30;
/** Each file the app serves stays under this, as the issue asks (2 MB). */
export const BUDGET_BYTES = 1_950_000;
/** Constant rate factors to try, best first, until a file fits the budget. */
export const H264_CRF = [20, 22, 24, 26, 28, 30, 32];
export const VP9_CRF = [32, 34, 36, 38, 40, 42, 44];
/** The moment the posters show: the vote has just moved the song to the top. */
const POSTER_AT = 15.9;

declare global {
  interface Window {
    applyFrame: typeof applyFrame;
  }
}

function ffmpeg(args: string[]) {
  execFileSync(
    "ffmpeg",
    ["-hide_banner", "-loglevel", "error", "-y", ...args],
    {
      stdio: "inherit",
    },
  );
}

/** Every still each screen uses, so the stage can load them all before filming. */
function imagesOf(timeline: Timeline): Record<Device, string[]> {
  const images = {} as Record<Device, string[]>;
  for (const d of DEVICES)
    images[d] = [
      ...new Set(
        timeline.shots.filter((s) => s.device === d).map((s) => s.image),
      ),
    ];
  return images;
}

async function openStage(
  browser: Browser,
  layout: Layout,
  timeline: Timeline,
  capture: string,
): Promise<Page> {
  const { width, height } = SIZES[layout];
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: 1,
  });
  const fontFile = path.join(
    ROOT,
    "node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
  );
  await page.route("http://stage.local/**", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/")
      return route.fulfill({
        contentType: "text/html",
        body: stageHtml(layout, imagesOf(timeline)),
      });
    if (url.pathname === "/font.woff2")
      return route.fulfill({
        contentType: "font/woff2",
        body: readFileSync(fontFile),
      });
    const name = decodeURIComponent(url.pathname.replace(/^\/img\//, ""));
    return route.fulfill({
      contentType: "image/png",
      body: readFileSync(path.join(capture, path.basename(name))),
    });
  });
  await page.goto("http://stage.local/");
  await page.addScriptTag({
    content: `window.applyFrame = ${applyFrame.toString()};`,
  });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      [...document.images].filter((i) => i.src).map((i) => i.decode()),
    );
  });
  return page;
}

async function show(page: Page, frame: Frame, layout: Layout) {
  await page.evaluate(([f, dim]) => window.applyFrame(f, dim), [
    frame,
    layout === "wide" || layout === "tall",
  ] as const);
  // QR images in the scan are set on the fly; wait for them before the photo.
  await page.evaluate(() =>
    Promise.all(
      [...document.querySelectorAll<HTMLImageElement>(".qr img")]
        .filter((i) => i.getAttribute("src"))
        .map((i) => i.decode().catch(() => undefined)),
    ),
  );
}

/** Films `layout` from `start` to `end` into numbered PNGs in `dir`. */
async function film(
  browser: Browser,
  layout: Layout,
  timeline: Timeline,
  capture: string,
  dir: string,
  start = 0,
  end = timeline.duration,
) {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const page = await openStage(browser, layout, timeline, capture);
  const times = frameTimes(start, end, FPS);
  for (const [i, t] of times.entries()) {
    await show(page, frameAt(timeline, t, start, end), layout);
    await page.screenshot({
      path: path.join(dir, `${String(i).padStart(5, "0")}.png`),
    });
  }
  await page.close();
}

/** Encodes the PNGs in `dir` at the best quality that fits the budget; returns the file's size. */
function encode(dir: string, out: string, codec: "h264" | "vp9"): number {
  const input = ["-framerate", String(FPS), "-i", path.join(dir, "%05d.png")];
  for (const crf of codec === "h264" ? H264_CRF : VP9_CRF) {
    ffmpeg(
      codec === "h264"
        ? [
            ...input,
            "-c:v",
            "libx264",
            "-preset",
            "veryslow",
            "-crf",
            String(crf),
            "-pix_fmt",
            "yuv420p",
            "-movflags",
            "+faststart",
            "-an",
            out,
          ]
        : [
            ...input,
            "-c:v",
            "libvpx-vp9",
            "-b:v",
            "0",
            "-crf",
            String(crf),
            "-deadline",
            "good",
            "-cpu-used",
            "1",
            "-row-mt",
            "1",
            "-pix_fmt",
            "yuv420p",
            "-an",
            out,
          ],
    );
    const size = statSync(out).size;
    if (size <= BUDGET_BYTES) return size;
  }
  throw new Error(
    `${path.basename(out)} does not fit in ${BUDGET_BYTES} bytes.`,
  );
}

/** A poster: one frame as a JPEG. */
function poster(dir: string, index: number, out: string) {
  ffmpeg([
    "-i",
    path.join(dir, `${String(index).padStart(5, "0")}.png`),
    "-q:v",
    "3",
    out,
  ]);
}

export async function renderAll(
  browser: Browser,
  timeline: Timeline,
  capture: string,
  out: string,
) {
  checkTimeline(timeline);
  mkdirSync(PUBLIC, { recursive: true });
  const frames = path.join(out, "frames");
  const sizes: string[] = [];

  for (const layout of ["wide", "tall"] as const) {
    const dir = path.join(frames, layout);
    await film(browser, layout, timeline, capture, dir);
    for (const [ext, codec] of [
      ["mp4", "h264"],
      ["webm", "vp9"],
    ] as const) {
      const file = path.join(PUBLIC, `how-it-works-${layout}.${ext}`);
      sizes.push(`${path.basename(file)}: ${encode(dir, file, codec)} bytes`);
    }
    poster(
      dir,
      Math.round(POSTER_AT * FPS),
      path.join(PUBLIC, `how-it-works-${layout}.jpg`),
    );
  }
  writeFileSync(
    path.join(PUBLIC, "how-it-works.vtt"),
    captionsVtt(timeline.captions),
  );

  // A sheet of stills: the middle of each caption, twice, from the wide video.
  const wide = path.join(frames, "wide");
  const picks = timeline.captions.flatMap((c) => [
    c.from + (c.to - c.from) * 0.35,
    c.from + (c.to - c.from) * 0.8,
  ]);
  const sheet = path.join(out, "sheet");
  rmSync(sheet, { recursive: true, force: true });
  mkdirSync(sheet, { recursive: true });
  picks.forEach((t, i) =>
    copyFileSync(
      path.join(wide, `${String(Math.round(t * FPS)).padStart(5, "0")}.png`),
      path.join(sheet, `${String(i).padStart(5, "0")}.png`),
    ),
  );
  mkdirSync(path.join(ROOT, "docs/video"), { recursive: true });
  ffmpeg([
    "-framerate",
    "1",
    "-i",
    path.join(sheet, "%05d.png"),
    "-vf",
    "scale=640:-1,tile=2x4:padding=8:margin=8:color=0x121212",
    "-frames:v",
    "1",
    "-q:v",
    "4",
    path.join(ROOT, "docs/video/stills.jpg"),
  ]);

  // The short loop, wide.
  const { start, end } = STORY.loop;
  const loopDir = path.join(frames, "loop");
  await film(browser, "wide", timeline, capture, loopDir, start, end);
  for (const [ext, codec] of [
    ["mp4", "h264"],
    ["webm", "vp9"],
  ] as const) {
    const file = path.join(PUBLIC, `bonfire-loop.${ext}`);
    sizes.push(`${path.basename(file)}: ${encode(loopDir, file, codec)} bytes`);
  }
  poster(
    loopDir,
    Math.round((POSTER_AT - start) * FPS),
    path.join(PUBLIC, "bonfire-loop.jpg"),
  );

  // Each screen alone, every frame a key frame, for the Blender scene to use as textures.
  if (process.env.VIDEO_SKIP_SCREENS !== "1") {
    const screens = path.join(out, "screens");
    mkdirSync(screens, { recursive: true });
    for (const device of DEVICES) {
      const dir = path.join(frames, device);
      await film(browser, device, timeline, capture, dir);
      ffmpeg([
        "-framerate",
        String(FPS),
        "-i",
        path.join(dir, "%05d.png"),
        "-c:v",
        "libx264",
        "-preset",
        "medium",
        "-crf",
        "12",
        "-g",
        "1",
        "-pix_fmt",
        "yuv420p",
        path.join(screens, `${device}.mp4`),
      ]);
    }
    writeFileSync(
      path.join(screens, "timeline.json"),
      JSON.stringify({ fps: FPS, ...timeline, loop: STORY.loop }, null, 2),
    );
  }
  if (process.env.VIDEO_KEEP_FRAMES !== "1")
    rmSync(frames, { recursive: true, force: true });
  console.log(sizes.join("\n"));
}
