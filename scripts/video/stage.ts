import type { Device, Frame } from "./timeline";

/**
 * The page the flat video is filmed on: the real app's stills inside a plain TV and two phones, with
 * the caption above. `applyFrame` runs in that page and sets everything for one frame.
 */

export type Layout = "wide" | "tall" | Device;

/** The picture size of each layout: the two video shapes, and each screen alone (for Blender). */
export const SIZES: Record<Layout, { width: number; height: number }> = {
  wide: { width: 1920, height: 1080 },
  tall: { width: 1080, height: 1920 },
  tv: { width: 1920, height: 1080 },
  host: { width: 824, height: 1830 },
  guest: { width: 824, height: 1830 },
};

/** Who holds each screen, said under it so it is clear who sees what. */
export const LABELS: Record<Device, string> = {
  tv: "The TV",
  host: "Your phone",
  guest: "A friend’s phone",
};

const escapeHtml = (text: string) =>
  text.replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!,
  );

/** One screen: two planes (the second only while the end fades into the start), each with every still. */
function screenHtml(device: Device, images: string[]): string {
  const plane = (i: number) => `<div class="plane" data-plane="${i}">
    ${images.map((img) => `<img data-img="${escapeHtml(img)}" src="/img/${encodeURIComponent(img)}" alt="">`).join("")}
    <div class="scan"><div class="qr"><img alt=""><i></i><i></i><i></i><i></i></div></div>
    <div class="tap"></div>
  </div>`;
  return `<div class="screen" data-device="${device}">${plane(0)}${plane(1)}</div>`;
}

const CSS = `
@font-face{font-family:Inter;src:url(/font.woff2) format("woff2");font-weight:100 900}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:100%;height:100%;overflow:hidden;background:#121212;color:#f0eeee;
  font-family:Inter,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
body{background:radial-gradient(120% 90% at 50% 105%,#3a1c14 0%,#1a1312 45%,#121212 80%)}
.screen{position:relative;overflow:hidden;background:#000}
.plane{position:absolute;inset:0}
.plane img[data-img]{position:absolute;inset:0;width:100%;height:100%;opacity:0}
.scan{position:absolute;inset:0;opacity:0;display:grid;place-items:center;
  background:radial-gradient(circle at 50% 45%,#3a3633 0%,#161413 60%,#0b0a0a 100%)}
.qr{position:relative;width:64%;aspect-ratio:1;transform-origin:50% 50%}
.qr img{width:100%;height:100%;border-radius:4%;filter:brightness(.92) contrast(.95)}
.qr i{position:absolute;width:18%;height:18%;border:solid #ffd84d;border-width:0}
.qr i:nth-of-type(1){left:-9%;top:-9%;border-left-width:6px;border-top-width:6px;border-top-left-radius:22%}
.qr i:nth-of-type(2){right:-9%;top:-9%;border-right-width:6px;border-top-width:6px;border-top-right-radius:22%}
.qr i:nth-of-type(3){left:-9%;bottom:-9%;border-left-width:6px;border-bottom-width:6px;border-bottom-left-radius:22%}
.qr i:nth-of-type(4){right:-9%;bottom:-9%;border-right-width:6px;border-bottom-width:6px;border-bottom-right-radius:22%}
.tap{position:absolute;width:15%;aspect-ratio:1;border-radius:50%;opacity:0;
  background:rgba(255,255,255,.35);border:3px solid rgba(255,255,255,.9);
  box-shadow:0 0 0 2px rgba(0,0,0,.25);transform:translate(-50%,-50%)}

.stage{position:absolute;inset:0;display:grid}
.device{display:grid;justify-items:center;gap:22px}
.label{font-size:26px;font-weight:600;color:#b8b3b3;letter-spacing:.01em}
.tv-body{padding:14px;background:#050505;border-radius:14px;box-shadow:0 0 0 2px #2b2727,0 30px 80px rgba(0,0,0,.6)}
.tv-body .screen{border-radius:4px}
.tv-stand{width:24%;height:18px;margin:0 auto;background:linear-gradient(#1b1919,#0c0b0b);border-radius:0 0 10px 10px}
.phone-body{padding:11px;background:#050505;border-radius:46px;box-shadow:0 0 0 2px #2b2727,0 30px 80px rgba(0,0,0,.6)}
.phone-body .screen{border-radius:36px}
.caption-wrap{position:relative;display:grid;place-items:center}
.caption{position:absolute;font-weight:750;letter-spacing:-.02em;text-align:center;line-height:1.1;opacity:0}

/* Wide: caption on top, the TV on the left, both phones on the right. */
.wide .stage{grid-template-rows:170px 1fr;padding:0 50px 44px}
.wide .caption{font-size:68px}
.wide .row{display:flex;align-items:center;justify-content:space-between}
.wide .tv .screen{width:980px;height:551px}
.wide .phones{display:flex;gap:44px}
.wide .phone .screen{width:351px;height:780px}

/* Tall: caption on top, the TV across, both phones under it. */
.tall .stage{grid-template-rows:250px auto 1fr;padding:0 50px 70px}
.tall .caption{font-size:66px;max-width:1000px}
.tall .tv .screen{width:952px;height:535px}
.tall .phones{display:flex;gap:56px;justify-content:center;align-items:flex-end;padding-top:40px}
.tall .phone .screen{width:376px;height:835px}

/* One screen alone, filling the picture: textures for the 3D scene. */
.alone .screen{position:absolute;inset:0}
`;

/** The whole stage page for `layout`, given every still each screen uses. */
export function stageHtml(
  layout: Layout,
  images: Record<Device, string[]>,
): string {
  const device = (d: Device) =>
    `<div class="device ${d === "tv" ? "tv" : "phone"}" data-frame="${d}">
      <div><div class="${d === "tv" ? "tv-body" : "phone-body"}">${screenHtml(d, images[d])}</div>
      ${d === "tv" ? '<div class="tv-stand"></div>' : ""}</div>
      <p class="label">${escapeHtml(LABELS[d])}</p>
    </div>`;
  let body: string;
  if (layout === "wide" || layout === "tall") {
    const caption = `<div class="caption-wrap"><p class="caption" data-plane="0"></p><p class="caption" data-plane="1"></p></div>`;
    const phones = `<div class="phones">${device("host")}${device("guest")}</div>`;
    body =
      layout === "wide"
        ? `<div class="stage">${caption}<div class="row">${device("tv")}${phones}</div></div>`
        : `<div class="stage">${caption}${device("tv")}${phones}</div>`;
  } else {
    body = screenHtml(layout, images[layout]);
  }
  const { width, height } = SIZES[layout];
  return `<!doctype html><html><head><meta charset="utf-8">
<style>${CSS} html,body{width:${width}px;height:${height}px}</style></head>
<body class="${layout === "wide" || layout === "tall" ? layout : "alone"}">${body}</body></html>`;
}

/**
 * Runs in the stage page: shows `frame`. Self-contained (it is sent to the page as text), so it uses
 * nothing from this module.
 */
export function applyFrame(frame: Frame, showBrightness: boolean): void {
  const ease = (v: number) => {
    const t = Math.min(1, Math.max(0, v));
    return t * t * (3 - 2 * t);
  };
  const brightness: Record<string, number> = {};
  for (let p = 0; p < 2; p++) {
    const group = frame[p];
    document
      .querySelectorAll<HTMLElement>(`.caption[data-plane="${p}"]`)
      .forEach((el) => {
        const caption = group?.state.caption;
        el.textContent = caption?.text ?? "";
        el.style.opacity = String(
          caption ? caption.opacity * group.opacity : 0,
        );
      });
    document.querySelectorAll<HTMLElement>(".screen").forEach((screen) => {
      const device = screen.dataset.device!;
      const plane = screen.querySelector<HTMLElement>(
        `.plane[data-plane="${p}"]`,
      )!;
      plane.style.opacity = String(group ? group.opacity : 0);
      if (!group) return;
      const state = group.state.screens[device as "tv"];
      brightness[device] =
        (brightness[device] ?? 0) * (1 - group.opacity) +
        state.brightness * group.opacity;
      plane
        .querySelectorAll<HTMLImageElement>("img[data-img]")
        .forEach((img) => {
          const i = state.layers.findIndex((l) => l.image === img.dataset.img);
          img.style.opacity = i < 0 ? "0" : String(state.layers[i].opacity);
          img.style.zIndex = String(i + 1);
        });

      const scan = plane.querySelector<HTMLElement>(".scan")!;
      scan.style.zIndex = "10";
      scan.style.opacity = String(state.scan ? state.scan.opacity : 0);
      if (state.scan) {
        const qr = scan.querySelector<HTMLImageElement>(".qr img")!;
        const src = `/img/${encodeURIComponent(state.scan.image)}`;
        if (qr.getAttribute("src") !== src) qr.setAttribute("src", src);
        // The phone moves gently closer to the code, then holds still while it reads it.
        const k = ease(state.scan.progress / 0.7);
        scan.querySelector<HTMLElement>(".qr")!.style.transform =
          `scale(${0.78 + 0.22 * k}) rotate(${(1 - k) * -4}deg)`;
      }

      const tap = plane.querySelector<HTMLElement>(".tap")!;
      tap.style.zIndex = "11";
      if (!state.tap) tap.style.opacity = "0";
      else {
        const { x, y, progress } = state.tap;
        // Lands (shrinking onto the button), holds, then lifts and fades.
        const land = ease(progress / 0.35);
        const lift = ease((progress - 0.6) / 0.4);
        tap.style.left = `${x * 100}%`;
        tap.style.top = `${y * 100}%`;
        tap.style.opacity = String(land * (1 - lift));
        tap.style.transform = `translate(-50%,-50%) scale(${1.4 - 0.4 * land + 0.4 * lift})`;
      }
    });
  }
  if (!showBrightness) return;
  document.querySelectorAll<HTMLElement>("[data-frame]").forEach((el) => {
    const b = brightness[el.dataset.frame!] ?? 1;
    el.style.filter = b >= 0.999 ? "" : `brightness(${b.toFixed(3)})`;
  });
}
