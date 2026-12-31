/**
 * Plain made-up covers for the video's invented songs: a sky, a sun and two hills in colours picked from
 * the song's id. No text, logo or real artwork, so nothing in the video belongs to anyone else.
 */

/** A small stable hash of `text`, so the same id always gets the same cover. */
export function hashOf(text: string): number {
  let h = 2166136261;
  for (const ch of text) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** An SVG cover, 16:9 like a video thumbnail, for the song with this id. */
export function coverSvg(id: string, width = 640, height = 360): string {
  const h = hashOf(id);
  const hue = h % 360;
  const sky = `hsl(${hue} 55% 28%)`;
  const glow = `hsl(${(hue + 40) % 360} 75% 62%)`;
  const near = `hsl(${(hue + 200) % 360} 35% 18%)`;
  const far = `hsl(${(hue + 180) % 360} 30% 30%)`;
  const sunX = 0.25 + ((h >>> 9) % 50) / 100;
  const w = width;
  const y = (f: number) => (height * f).toFixed(1);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${height}" viewBox="0 0 ${w} ${height}">
<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky}"/><stop offset="1" stop-color="${glow}"/></linearGradient></defs>
<rect width="${w}" height="${height}" fill="url(#s)"/>
<circle cx="${(w * sunX).toFixed(1)}" cy="${y(0.52)}" r="${y(0.17)}" fill="hsl(${(hue + 50) % 360} 90% 80%)"/>
<path d="M0 ${y(0.7)} Q ${w * 0.3} ${y(0.5)} ${w * 0.6} ${y(0.66)} T ${w} ${y(0.6)} V ${height} H 0 Z" fill="${far}"/>
<path d="M0 ${y(0.85)} Q ${w * 0.4} ${y(0.68)} ${w * 0.75} ${y(0.82)} T ${w} ${y(0.78)} V ${height} H 0 Z" fill="${near}"/>
</svg>`;
}
