import type { Device, State } from "./timeline";

/**
 * The page the flat video is filmed on: the real app's stills inside a TV and two phones in a firelit
 * room, the caption above, and a camera that moves in on the screen that matters. `applyState` runs in
 * that page and sets everything for one frame.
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

/** The band at the top kept for the caption; the camera centres what it looks at below it. */
export const CAPTION_BAND: Record<"wide" | "tall", number> = {
  wide: 150,
  tall: 230,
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

/** One still as drawn: the picture, or a phone camera's view of a QR code. */
const LAYER = `<div class="layer"><img class="shot" alt="">
  <div class="scan"><div class="qr"><img alt=""><i></i><i></i><i></i><i></i></div></div>
  <div class="clear"></div><div class="rows"></div></div>`;

/** One screen: the still arriving over the one before, the wipe's edge, and the finger. */
const screenHtml = (device: Device) =>
  `<div class="screen" data-device="${device}">${LAYER}${LAYER}<div class="edge"></div><div class="tap"></div><div class="dim"></div></div>`;

const CSS = `
@font-face{font-family:Inter;src:url(/font.woff2) format("woff2");font-weight:100 900}
*{box-sizing:border-box;margin:0;padding:0}
html,body{overflow:hidden;background:#120d0b;color:#f0eeee;
  font-family:Inter,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
.screen{position:relative;overflow:hidden;background:#000}
.layer{position:absolute;inset:0;overflow:hidden;background:#000}
.layer img.shot{position:absolute;inset:0;width:100%;height:100%}
.scan{position:absolute;inset:0;display:none;place-items:center;
  background:radial-gradient(circle at 50% 45%,#3a3633 0%,#161413 60%,#0b0a0a 100%)}
.qr{position:relative;width:64%;aspect-ratio:1;transform-origin:50% 50%}
.qr img{width:100%;height:100%;border-radius:4%;filter:brightness(.92) contrast(.95)}
.qr i{position:absolute;width:18%;height:18%;border:solid #ffd84d;border-width:0}
.qr i:nth-of-type(1){left:-9%;top:-9%;border-left-width:6px;border-top-width:6px;border-top-left-radius:22%}
.qr i:nth-of-type(2){right:-9%;top:-9%;border-right-width:6px;border-top-width:6px;border-top-right-radius:22%}
.qr i:nth-of-type(3){left:-9%;bottom:-9%;border-left-width:6px;border-bottom-width:6px;border-bottom-left-radius:22%}
.qr i:nth-of-type(4){right:-9%;bottom:-9%;border-right-width:6px;border-bottom-width:6px;border-bottom-right-radius:22%}
.clear{position:absolute;display:none;background:#121212}
.rows{position:absolute;inset:0;pointer-events:none}
.rows div{position:absolute;background-repeat:no-repeat;background-color:#121212}
.rows div.climb{box-shadow:0 10px 30px rgba(0,0,0,.65),0 0 0 1px rgba(255,142,142,.35);border-radius:6px}
.edge{position:absolute;top:0;bottom:0;width:3px;margin-left:-1px;display:none;
  background:rgba(255,214,170,.9);box-shadow:0 0 18px 6px rgba(255,150,90,.55)}
.dim{position:absolute;inset:0;background:#000;opacity:0;z-index:6;pointer-events:none}
.tap{position:absolute;width:15%;aspect-ratio:1;border-radius:50%;opacity:0;z-index:5;
  background:rgba(255,255,255,.35);border:3px solid rgba(255,255,255,.9);
  box-shadow:0 0 0 2px rgba(0,0,0,.25);transform:translate(-50%,-50%)}

/* The room: firelight from the lower left, the TV's own light, a dark edge. */
.room{position:absolute;inset:0;overflow:hidden}
.fire{position:absolute;inset:-10%;
  background:radial-gradient(75% 65% at 10% 108%,rgba(255,132,50,.72) 0%,rgba(200,74,30,.36) 38%,rgba(60,22,12,0) 72%),
             radial-gradient(60% 50% at 92% 112%,rgba(255,150,70,.32) 0%,rgba(80,30,15,0) 65%)}
.vignette{position:absolute;inset:0;background:radial-gradient(120% 100% at 50% 45%,rgba(0,0,0,0) 55%,rgba(0,0,0,.55) 100%)}
.world{position:absolute;left:0;top:0;transform-origin:0 0}
.ambient{position:absolute;z-index:-1;pointer-events:none;opacity:.6;filter:saturate(1.4)}
.ambient img{width:100%;height:100%}
.cast{position:absolute;inset:-35% -60%;pointer-events:none;border-radius:50%;z-index:-1}

.stage{position:absolute;inset:0;display:grid}
.device{position:relative;display:grid;justify-items:center;gap:22px}
.label{font-size:26px;font-weight:600;color:#c9bdb6;letter-spacing:.01em}
.tv-body{position:relative;padding:14px;background:#060505;border-radius:14px;box-shadow:0 0 0 2px #2e2522,0 30px 80px rgba(0,0,0,.6)}
.tv-body .screen{border-radius:4px}
.tv-stand{width:24%;height:18px;margin:0 auto;background:linear-gradient(#2a1d18,#0c0908);border-radius:0 0 10px 10px}
.phone-body{position:relative;padding:11px;background:#060505;border-radius:46px;box-shadow:0 0 0 2px #2e2522,0 30px 80px rgba(0,0,0,.6)}
.phone-body .screen{border-radius:36px}
.rim{position:absolute;inset:0;border-radius:inherit;pointer-events:none}
.caption-band{position:absolute;left:0;right:0;top:0;display:grid;place-items:center;
  background:linear-gradient(rgba(18,13,11,.92) 0%,rgba(18,13,11,.75) 65%,rgba(18,13,11,0) 100%)}
.caption{position:absolute;font-weight:750;letter-spacing:-.02em;text-align:center;line-height:1.1;opacity:0;
  text-shadow:0 2px 24px rgba(0,0,0,.6)}

/* Wide: the TV on the left, both phones on the right, under the caption. */
.wide .stage{top:150px;padding:0 50px 44px}
.wide .caption-band{height:190px}
.wide .caption{font-size:68px}
.wide .row{display:flex;align-items:center;justify-content:space-between}
.wide .tv .screen{width:980px;height:551px}
.wide .phones{display:flex;gap:44px}
.wide .phone .screen{width:351px;height:780px}

/* Tall: the TV across, both phones under it. */
.tall .stage{top:230px;grid-template-rows:auto 1fr;padding:0 50px 70px}
.tall .caption-band{height:280px}
.tall .caption{font-size:66px;max-width:1000px}
.tall .tv .screen{width:952px;height:535px}
.tall .phones{display:flex;gap:56px;justify-content:center;align-items:flex-end;padding-top:40px}
.tall .phone .screen{width:376px;height:835px}

/* One screen alone, filling the picture: textures for the 3D scene. */
.alone .screen{position:absolute;inset:0}
`;

/** The whole stage page for `layout`. Stills are loaded as /img/<name>. */
export function stageHtml(layout: Layout, images: string[]): string {
  const { width, height } = SIZES[layout];
  const device = (d: Device) =>
    `<div class="device ${d === "tv" ? "tv" : "phone"}" data-frame="${d}">
      <div class="${d === "tv" ? "tv-body" : "phone-body"}">
        ${d === "tv" ? '<div class="ambient"><img alt=""></div>' : '<div class="cast"></div>'}
        ${screenHtml(d)}<div class="rim"></div></div>
      ${d === "tv" ? '<div class="tv-stand"></div>' : ""}
      <p class="label">${escapeHtml(LABELS[d])}</p>
    </div>`;
  // Every still, hidden, so the browser has them all decoded before filming.
  const preload = `<div style="display:none">${images.map((i) => `<img src="/img/${encodeURIComponent(i)}" alt="">`).join("")}</div>`;
  let body: string;
  if (layout === "wide" || layout === "tall") {
    const phones = `<div class="phones">${device("host")}${device("guest")}</div>`;
    const stage =
      layout === "wide"
        ? `<div class="stage"><div class="row">${device("tv")}${phones}</div></div>`
        : `<div class="stage">${device("tv")}${phones}</div>`;
    body = `<div class="room"><div class="fire"></div>
      <div class="world" style="width:${width}px;height:${height}px">${stage}</div>
      <div class="vignette"></div></div>
      <div class="caption-band"><p class="caption" data-k="0"></p></div>`;
  } else {
    body = screenHtml(layout);
  }
  return `<!doctype html><html><head><meta charset="utf-8">
<style>${CSS} html,body{width:${width}px;height:${height}px}</style></head>
<body class="${layout === "wide" || layout === "tall" ? layout : "alone"}">${body}${preload}</body></html>`;
}

/**
 * Runs in the stage page: shows `state`. Self-contained (it is sent to the page as text), so it uses
 * nothing from this module. Returns once every picture it set has been decoded.
 */
export async function applyState(
  state: State,
  layout: string,
  band: number,
): Promise<void> {
  const ease = (v: number) => {
    const t = Math.min(1, Math.max(0, v));
    return t * t * (3 - 2 * t);
  };
  const pending: Promise<unknown>[] = [];
  const setSrc = (img: HTMLImageElement, name: string) => {
    const src = `/img/${encodeURIComponent(name)}`;
    if (img.getAttribute("src") !== src) {
      img.setAttribute("src", src);
      pending.push(img.decode().catch(() => undefined));
    }
  };
  const pct = (v: number) => `${(v * 100).toFixed(3)}%`;
  type Layer = State["screens"]["tv"]["current"];

  function drawLayer(el: HTMLElement, layer: Layer | null) {
    el.style.display = layer ? "" : "none";
    if (!layer) return;
    const shot = el.querySelector<HTMLImageElement>("img.shot")!;
    const scan = el.querySelector<HTMLElement>(".scan")!;
    setSrc(shot, layer.image);
    scan.style.display = layer.scan ? "grid" : "none";
    if (layer.scan) {
      setSrc(
        scan.querySelector<HTMLImageElement>(".qr img")!,
        layer.scan.image,
      );
      // The phone moves gently closer to the code, then holds still while it reads it.
      const k = ease(layer.scan.progress / 0.7);
      scan.querySelector<HTMLElement>(".qr")!.style.transform =
        `scale(${0.78 + 0.22 * k}) rotate(${(1 - k) * -4}deg)`;
    }
  }

  document.querySelectorAll<HTMLElement>(".screen").forEach((screen) => {
    const s = state.screens[screen.dataset.device as "tv"];
    const [prevEl, curEl] = [
      ...screen.querySelectorAll<HTMLElement>(":scope > .layer"),
    ];
    drawLayer(prevEl, s.previous);
    drawLayer(curEl, s.current);
    const p = s.progress;
    for (const el of [prevEl, curEl]) {
      el.style.transform = "";
      el.style.filter = "";
      el.style.clipPath = "";
      el.style.zIndex = el === curEl ? "2" : "1";
    }
    const edge = screen.querySelector<HTMLElement>(".edge")!;
    edge.style.display = "none";
    const clear = curEl.querySelector<HTMLElement>(".clear")!;
    const rows = curEl.querySelector<HTMLElement>(".rows")!;
    clear.style.display = "none";
    rows.innerHTML = "";

    if (s.previous) {
      switch (s.enter) {
        case "slide":
          curEl.style.transform = `translateX(${pct(1 - p)})`;
          prevEl.style.transform = `translateX(${pct(-0.3 * p)})`;
          prevEl.style.filter = `brightness(${1 - 0.5 * p})`;
          break;
        case "rise":
          curEl.style.transform = `translateY(${pct(1 - p)})`;
          prevEl.style.filter = `brightness(${1 - 0.5 * p})`;
          break;
        case "wipe":
          curEl.style.clipPath = `inset(0 ${pct(1 - p)} 0 0)`;
          edge.style.display = "block";
          edge.style.left = pct(p);
          edge.style.zIndex = "3";
          edge.style.opacity = String(Math.min(1, 4 * p, 4 * (1 - p)));
          break;
        case "dip":
          if (p < 0.5) {
            prevEl.style.zIndex = "3";
            prevEl.style.filter = `brightness(${1 - 2 * p})`;
          } else curEl.style.filter = `brightness(${2 * p - 1})`;
          break;
        case "scroll": {
          // The same page moving: the new picture slides into place and the old one fills the gap.
          const d = s.scroll;
          curEl.style.transform = `translateY(${pct(d * (1 - p))})`;
          prevEl.style.transform = `translateY(${pct(-d * p)})`;
          // Only the strip the new picture has not reached yet shows the old one.
          prevEl.style.clipPath =
            d >= 0
              ? `inset(${pct(d * p)} 0 ${pct(1 - d)} 0)`
              : `inset(${pct(1 + d)} 0 ${pct(-d * p)} 0)`;
          prevEl.style.zIndex = "3";
          break;
        }
        case "reorder": {
          // Each row is cut from the new still and travels from where it was; the one that moved most
          // goes last, on top, lifted a little.
          const moves = [...s.moves].sort(
            (a, b) => Math.abs(a.to.y - a.from.y) - Math.abs(b.to.y - b.from.y),
          );
          if (!moves.length) break;
          const top = Math.min(...moves.flatMap((m) => [m.from.y, m.to.y]));
          const bottom = Math.max(
            ...moves.flatMap((m) => [m.from.y + m.from.h, m.to.y + m.to.h]),
          );
          const left = Math.min(...moves.map((m) => m.to.x));
          const right = Math.max(...moves.map((m) => m.to.x + m.to.w));
          Object.assign(clear.style, {
            display: "block",
            left: pct(left),
            top: pct(top),
            width: pct(right - left),
            height: pct(bottom - top),
          });
          const src = `url("/img/${encodeURIComponent(s.current.image)}")`;
          const most = moves.at(-1)!;
          for (const m of moves) {
            const row = document.createElement("div");
            const y = m.from.y + (m.to.y - m.from.y) * p;
            const lift = m === most ? Math.sin(Math.PI * p) : 0;
            if (m === most) row.className = lift > 0.02 ? "climb" : "";
            Object.assign(row.style, {
              left: pct(m.to.x),
              top: pct(y),
              width: pct(m.to.w),
              height: pct(m.to.h),
              backgroundImage: src,
              backgroundSize: `${(100 / m.to.w).toFixed(4)}% ${(100 / m.to.h).toFixed(4)}%`,
              backgroundPosition: `${pct(m.to.x / (1 - m.to.w))} ${pct(m.to.y / (1 - m.to.h))}`,
              transform: `scale(${1 + 0.03 * lift})`,
              zIndex: m === most ? "2" : "1",
            });
            rows.appendChild(row);
          }
          break;
        }
      }
    }

    const tap = screen.querySelector<HTMLElement>(".tap")!;
    if (!s.tap) tap.style.opacity = "0";
    else {
      const { x, y, progress } = s.tap;
      // Lands (shrinking onto the button), holds, then lifts and fades.
      const land = ease(progress / 0.35);
      const lift = ease((progress - 0.6) / 0.4);
      tap.style.left = pct(x);
      tap.style.top = pct(y);
      tap.style.opacity = String(land * (1 - lift));
      tap.style.transform = `translate(-50%,-50%) scale(${1.4 - 0.4 * land + 0.4 * lift})`;
    }
  });

  if (layout !== "wide" && layout !== "tall") {
    await Promise.all(pending);
    return;
  }

  // Caption.
  const caption = document.querySelector<HTMLElement>(".caption")!;
  caption.textContent = state.caption?.text ?? "";
  caption.style.opacity = String(state.caption?.opacity ?? 0);

  // Firelight, and the light the TV casts on the room and the phones.
  document.querySelector<HTMLElement>(".fire")!.style.opacity = String(
    Math.min(1, 0.92 * state.fire),
  );
  const tvImage = state.screens.tv.current.image;
  const ambient = document.querySelector<HTMLElement>(".ambient")!;
  // A tiny copy of the TV's picture, stretched: as soft as a blur, at no cost.
  setSrc(ambient.querySelector("img")!, `ambient-${tvImage}`);
  Object.assign(ambient.style, {
    left: "-6%",
    top: "-8%",
    width: "112%",
    height: "116%",
    opacity: state.glow ? "0.7" : "0.35",
  });
  const [r, g, b] = state.glow ?? [255, 140, 80];
  // Brighten the colour so it reads as light, whatever the picture's own brightness.
  const peak = Math.max(r, g, b, 1);
  const [lr, lg, lb] = [r, g, b].map((c) => Math.round((c / peak) * 255));
  const strength = state.glow ? 0.45 : 0.22;
  document.querySelectorAll<HTMLElement>(".cast").forEach((el) => {
    el.style.background = `radial-gradient(closest-side,rgba(${lr},${lg},${lb},${strength}) 0%,rgba(${lr},${lg},${lb},0) 100%)`;
  });
  document.querySelectorAll<HTMLElement>(".rim").forEach((el) => {
    const fromTv = el.parentElement!.classList.contains("phone-body");
    el.style.boxShadow = fromTv
      ? `inset 3px 0 0 rgba(${lr},${lg},${lb},${strength + 0.1}),inset 0 -2px 0 rgba(255,140,70,${0.25 * state.fire})`
      : `inset 0 -3px 0 rgba(255,140,70,${0.3 * state.fire})`;
  });

  // Brightness: the screens the eye should not be on dim a little.
  document.querySelectorAll<HTMLElement>("[data-frame]").forEach((el) => {
    const b = state.screens[el.dataset.frame as "tv"].brightness;
    el.querySelector<HTMLElement>(".dim")!.style.opacity = (1 - b).toFixed(3);
    el.querySelector<HTMLElement>(".label")!.style.opacity = (
      0.4 +
      0.6 * b
    ).toFixed(3);
  });

  // The camera: each view is a scale and the point of the stage at the picture's centre; between two
  // views the point moves straight and the scale changes evenly in proportion.
  const W = window.innerWidth;
  const H = window.innerHeight;
  const cx = W / 2;
  const cy = band + (H - band) / 2;
  const world = document.querySelector<HTMLElement>(".world")!;
  type View = State["camera"]["from"];
  const rects = ((
    window as unknown as { stageRects?: Record<string, DOMRect> }
  ).stageRects ??= (() => {
    world.style.transform = "";
    const out: Record<string, DOMRect> = {};
    document
      .querySelectorAll<HTMLElement>(".world .screen")
      .forEach((el) => (out[el.dataset.device!] = el.getBoundingClientRect()));
    return out;
  })());
  const resolve = (view: View) => {
    if (!view.device) return { s: 1, x: cx, y: cy };
    const r = rects[view.device];
    const fill = view.fill ?? 0.85;
    let s = (fill * (H - band)) / r.height;
    // A whole screen stays inside the picture; a close-up may crop the screen.
    s = Math.min(s, (0.96 * W) / (r.width * (fill > 1 ? 0.36 : 1)));
    const point = view.point ?? { x: 0.5, y: 0.5 };
    return { s, x: r.left + point.x * r.width, y: r.top + point.y * r.height };
  };
  const a = resolve(state.camera.from);
  const z = resolve(state.camera.to);
  const k = state.camera.k;
  const s = a.s * Math.pow(z.s / a.s, k);
  const px = a.x + (z.x - a.x) * k;
  const py = a.y + (z.y - a.y) * k;
  world.style.transform = `translate(${(cx - s * px).toFixed(2)}px,${(cy - s * py).toFixed(2)}px) scale(${s.toFixed(5)})`;
  await Promise.all(pending);
}
