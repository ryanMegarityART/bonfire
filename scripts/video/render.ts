import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import type { Browser, Page } from "@playwright/test";
import { STORY } from "./story";
import {
  applyState,
  CAPTION_BAND,
  SIZES,
  stageHtml,
  type Layout,
} from "./stage";
import {
  captionsVtt,
  checkTimeline,
  DEVICES,
  frameTimes,
  part,
  stateAt,
  type Rect,
  type State,
  type Timeline,
} from "./timeline";

/*
 * Part two of `npm run video`: films the stage page frame by frame and encodes the results.
 *   public/video/how-it-works-{wide,tall}.{mp4,webm,jpg}  the how-to video in both shapes, with posters
 *   public/video/how-it-works.vtt                         its captions as text
 *   public/video/bonfire-loop.{mp4,webm,jpg}              a short silent loop for elsewhere (a portfolio)
 *   docs/video/stills.jpg                                 a sheet of stills for review
 *   video-out/screens/{tv,host,guest}.mp4, timeline.json  each screen alone, for the 3D scene (docs/video.md)
 *   video-out/screens-loop/…                              the same for the short loop
 */

const ROOT = path.resolve(__dirname, "../..");
const PUBLIC = path.join(ROOT, "public/video");
const FPS = 30;
/** Each file the app serves stays under this, as the issue asks (2 MB). */
export const BUDGET_BYTES = 1_950_000;
/** Constant rate factors to try, best first, until a file fits the budget. */
export const H264_CRF = [20, 22, 24, 26, 28, 30, 32];
/** The moment the posters show: the voted song has just climbed to the top on the TV. */
const POSTER_AT = 17.6;

declare global {
  interface Window {
    applyState: typeof applyState;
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

/** Every still and QR code, and each TV still's tiny copy for its glow, so the stage can load them all before filming. */
function imagesOf(timeline: Timeline): string[] {
  return [
    ...new Set(
      timeline.shots.flatMap((s) => [
        s.image,
        ...(s.scan ? [s.scan] : []),
        ...(s.device === "tv" ? [`ambient-${s.image}`] : []),
      ]),
    ),
  ];
}

/** A 32x18 copy of each TV still: stretched behind the TV, it is the soft light the picture casts. */
function makeAmbients(timeline: Timeline, capture: string) {
  for (const s of timeline.shots)
    if (s.device === "tv")
      ffmpeg([
        "-i",
        path.join(capture, s.image),
        "-vf",
        "scale=32:18:flags=area",
        path.join(capture, `ambient-${s.image}`),
      ]);
}

/** The average colour of `rect` in a still, as 0–255 RGB: the light what plays on the TV gives off. */
export function averageColour(
  file: string,
  rect: Rect,
): [number, number, number] {
  const pixel = execFileSync("ffmpeg", [
    "-hide_banner",
    "-loglevel",
    "error",
    "-i",
    file,
    "-vf",
    `crop=iw*${rect.w}:ih*${rect.h}:iw*${rect.x}:ih*${rect.y},scale=1:1:flags=area`,
    "-f",
    "rawvideo",
    "-pix_fmt",
    "rgb24",
    "-",
  ]);
  return [pixel[0], pixel[1], pixel[2]];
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
    content: `window.applyState = ${applyState.toString()};`,
  });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      [...document.images].filter((i) => i.src).map((i) => i.decode()),
    );
  });
  return page;
}

async function show(page: Page, state: State, layout: Layout) {
  const band =
    layout === "wide" || layout === "tall" ? CAPTION_BAND[layout] : 0;
  await page.evaluate(([st, l, b]) => window.applyState(st, l, b), [
    state,
    layout,
    band,
  ] as const);
}

/** Films the whole of `timeline` (already made to loop, see `part`) into numbered PNGs in `dir`. */
async function film(
  browser: Browser,
  layout: Layout,
  timeline: Timeline,
  capture: string,
  dir: string,
) {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const page = await openStage(browser, layout, timeline, capture);
  for (const [i, t] of frameTimes(timeline.duration, FPS).entries()) {
    await show(page, stateAt(timeline, t), layout);
    await page.screenshot({
      path: path.join(dir, `${String(i).padStart(5, "0")}.png`),
    });
  }
  await page.close();
}

/** Each screen alone, every frame a key frame, and the timeline: textures for the Blender scene. */
async function filmScreens(
  browser: Browser,
  timeline: Timeline,
  capture: string,
  frames: string,
  out: string,
) {
  mkdirSync(out, { recursive: true });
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
      path.join(out, `${device}.mp4`),
    ]);
  }
  writeFileSync(
    path.join(out, "timeline.json"),
    JSON.stringify({ fps: FPS, ...timeline }, null, 2),
  );
}

/**
 * Encodes the PNGs in `dir` at the best quality that fits the budget; returns the file's size.
 * H.264 steps its quality down until it fits. VP9 is slow, so it aims at the budget in two passes
 * instead, a little lower each time it misses.
 */
function encode(dir: string, out: string, codec: "h264" | "vp9"): number {
  const input = ["-framerate", String(FPS), "-i", path.join(dir, "%05d.png")];
  if (codec === "h264") {
    for (const crf of H264_CRF) {
      ffmpeg([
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
      ]);
      const size = statSync(out).size;
      if (size <= BUDGET_BYTES) return size;
    }
  } else {
    const seconds =
      readdirSync(dir).filter((f) => f.endsWith(".png")).length / FPS;
    const log = path.join(dir, "vp9");
    for (const share of [0.93, 0.85, 0.75]) {
      const kbps = Math.floor((BUDGET_BYTES * 8 * share) / seconds / 1000);
      const vp9 = [
        "-c:v",
        "libvpx-vp9",
        "-b:v",
        `${kbps}k`,
        "-deadline",
        "good",
        "-row-mt",
        "1",
        "-pix_fmt",
        "yuv420p",
        "-an",
        "-passlogfile",
        log,
      ];
      ffmpeg([
        ...input,
        ...vp9,
        "-pass",
        "1",
        "-cpu-used",
        "4",
        "-f",
        "webm",
        "/dev/null",
      ]);
      ffmpeg([...input, ...vp9, "-pass", "2", "-cpu-used", "1", out]);
      const size = statSync(out).size;
      if (size <= BUDGET_BYTES) return size;
    }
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
  makeAmbients(timeline, capture);
  const whole = part(timeline, 0, timeline.duration);
  const { start, end } = STORY.loop;
  const loop = part(timeline, start, end);
  mkdirSync(PUBLIC, { recursive: true });
  const frames = path.join(out, "frames");
  const sizes: string[] = [];

  // VIDEO_LAYOUTS=wide: only the wide video, to look at a change sooner. Empty: neither, only the loop
  // and the stills (from the wide frames kept by VIDEO_KEEP_FRAMES).
  const layouts = (process.env.VIDEO_LAYOUTS ?? "wide,tall")
    .split(",")
    .filter(Boolean) as ("wide" | "tall")[];
  for (const layout of layouts) {
    const dir = path.join(frames, layout);
    await film(browser, layout, whole, capture, dir);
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
  const loopDir = path.join(frames, "loop");
  await film(browser, "wide", loop, capture, loopDir);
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

  if (process.env.VIDEO_SKIP_SCREENS !== "1") {
    await filmScreens(
      browser,
      whole,
      capture,
      path.join(frames, "screens"),
      path.join(out, "screens"),
    );
    await filmScreens(
      browser,
      loop,
      capture,
      path.join(frames, "screens-loop"),
      path.join(out, "screens-loop"),
    );
  }
  if (process.env.VIDEO_KEEP_FRAMES !== "1")
    rmSync(frames, { recursive: true, force: true });
  console.log(sizes.join("\n"));
}
