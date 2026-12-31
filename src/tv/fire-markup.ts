/*
 * The fire along the bottom of the TV's playing screen, as HTML and CSS: a bed of a few pre-drawn flames
 * (public/tv/flames.webp, from ./flames.svg) that overlap, some embers and a glow. Only transform and opacity
 * move, so a weak TV composites a few small pictures and never lays out or paints. ./fire.ts tends it.
 *
 * It has two parts, one under the player's column and one under the queue's, because a long queue leaves
 * room only on the left.
 */

/** Height of the fire's strip in vh; nothing of the fire is drawn above it. */
export const FIRE_HEIGHT_VH = 16;

interface Bed {
  id: string;
  /** Left and right ends, in % of the screen's width. */
  from: number;
  to: number;
  flames: number;
  embers: number;
}

const BEDS: readonly Bed[] = [
  // Ends before the queue's column, which starts at 62.6%.
  { id: "fire-stage", from: 1, to: 59, flames: 13, embers: 7 },
  // Overlaps the other, so the two read as one fire.
  { id: "fire-side", from: 44, to: 99, flames: 10, embers: 5 },
];

/** A number from 0 to 1 that looks random but is the same on every load. */
function scatter(index: number, salt: number): number {
  const x = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

const fixed = (n: number) => String(Math.round(n * 100) / 100);

function flame({ from, to, flames }: Bed, index: number): string {
  const along = (index + 0.5) / flames;
  // Low at both ends of the bed. Tallest is 13vh, which leaves room to lift.
  const taper = Math.pow(Math.sin(Math.PI * along), 0.55);
  const height = (8 + 5 * scatter(index, from + 1)) * taper;
  const width = height * (1.2 + 0.55 * scatter(index, from + 5));
  // Around its place in the bed; the picture is centred on it.
  const left = from + along * (to - from);
  return `<i class="flame" style="left:${fixed(left)}%;width:${fixed(width)}vh;height:${fixed(height)}vh;margin-left:-${fixed(width / 2)}vh;background-position:${((index * 2) % 3) * 50}% 0;animation-duration:${fixed(2.8 + 2 * scatter(index, 3))}s;animation-delay:-${fixed(9 * scatter(index, 4))}s"></i>`;
}

function ember({ from, to }: Bed, index: number): string {
  const left = from + 3 + (to - from - 6) * scatter(index, from + 7);
  return `<i class="ember" style="left:${fixed(left)}%;animation-duration:${fixed(8 + 5 * scatter(index, 8))}s;animation-delay:-${fixed(13 * scatter(index, 9))}s"></i>`;
}

const times = (count: number, make: (index: number) => string) =>
  Array.from({ length: count }, (_, index) => make(index)).join("");

/** The fire, out until ./fire.ts lights it. Decorative, so hidden from screen readers. */
export const FIRE_HTML = `<div id="fire" class="fire" aria-hidden="true">${BEDS.map(
  (bed) =>
    `<div id="${bed.id}" class="bed"><div class="glow" style="left:${bed.from}%;width:${bed.to - bed.from}%"></div><div class="flames">${times(bed.flames, (i) => flame(bed, i))}</div>${times(bed.embers, (i) => ember(bed, i))}</div>`,
).join("")}</div>`;

/**
 * Classes: `lit` on a bed with room for it; on the fire, `burning` while a song plays (embers only without
 * it), `lift` for a moment as a song starts, and `still` for a TV too weak to move it (only the glow).
 * z-index -1 keeps it under the player and all text whatever the layout does.
 */
export const FIRE_CSS = `
.fire{position:fixed;left:0;bottom:0;width:100%;height:${FIRE_HEIGHT_VH}vh;overflow:hidden;z-index:-1;
  pointer-events:none}
.bed{position:absolute;left:0;top:0;width:100%;height:100%;opacity:0;visibility:hidden;
  transition:opacity 1.5s ease-out,visibility 0s 1.5s}
.bed.lit{opacity:1;visibility:visible;transition-delay:0s}
.glow{position:absolute;bottom:-8vh;height:23vh;opacity:.5;
  background:radial-gradient(ellipse 50% 50% at 50% 50%,rgba(227,95,88,.3),rgba(230,132,58,.09) 55%,rgba(18,18,18,0))}
.flames{position:absolute;left:0;top:0;width:100%;height:100%;opacity:0;visibility:hidden;
  transform-origin:50% 100%;transition:opacity 2.5s ease-out,visibility 0s 2.5s}
.burning .lit .flames{opacity:1;visibility:visible;transition-delay:0s}
.lift .flames{animation:lift 5s ease-in-out}
@keyframes lift{35%{transform:scaleY(1.18)}}
.flame{position:absolute;bottom:-1.2vh;background-image:url(/tv/flames.webp);background-size:300% 100%;
  opacity:.4;transform-origin:50% 100%;will-change:transform,opacity;
  animation:sway 3s ease-in-out infinite alternate}
@keyframes sway{
  0%{opacity:.2;transform:translateX(-1.1vh) scale(1.05,.62) skewX(5deg)}
  35%{opacity:.46;transform:translateX(.3vh) scale(.96,.9) skewX(-3deg)}
  70%{opacity:.32;transform:translateX(.9vh) scale(1,.74) skewX(-6deg)}
  100%{opacity:.42;transform:translateX(-.4vh) scale(.92,1) skewX(2deg)}}
.ember{position:absolute;bottom:0;width:.42vh;height:.42vh;border-radius:50%;background:#ffa35c;opacity:0;
  will-change:transform,opacity;animation:ember 9s linear infinite}
@keyframes ember{
  0%{opacity:0;transform:translate(0,0)}
  12%{opacity:.8}
  40%{transform:translate(1.6vh,-6vh)}
  70%{opacity:.45;transform:translate(-.6vh,-10.5vh)}
  100%{opacity:0;transform:translate(1.4vh,-15vh)}}
.still .flames,.still .ember{display:none}
@media (prefers-reduced-motion:reduce){.fire .flames,.fire .ember{display:none}}
`;
