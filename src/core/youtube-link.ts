/** The provider id stored with YouTube tracks. */
export const YOUTUBE = "youtube";

/** YouTube video ids are exactly 11 URL-safe base64 characters. */
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

const WATCH_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
]);

/** Paths that carry the id as their second part, e.g. /shorts/<id>. */
const ID_PATHS = new Set(["shorts", "live", "embed"]);

/** Longest text looked at; share sheets add a line or two around the link. */
const MAX_TEXT = 2000;

/** True for a well-formed YouTube video id. */
export function isYouTubeId(id: string): boolean {
  return VIDEO_ID.test(id);
}

function idFromUrl(text: string): string | null {
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  // "https://youtube.com@evil.example" and odd ports are never what a share button makes.
  if (url.username || url.password || url.port) return null;
  const parts = url.pathname.split("/").filter(Boolean);
  let id: string | null | undefined = null;
  if (url.hostname === "youtu.be") id = parts.length === 1 ? parts[0] : null;
  else if (WATCH_HOSTS.has(url.hostname)) {
    if (parts.length === 1 && parts[0] === "watch")
      id = url.searchParams.get("v");
    else if (parts.length === 2 && ID_PATHS.has(parts[0])) id = parts[1];
  }
  return id && isYouTubeId(id) ? id : null;
}

/**
 * Whether `text` is meant as a link rather than as words to search for: any web address, or a bare YouTube
 * one, whether or not a song can be found in it.
 */
export function looksLikeLink(text: string): boolean {
  return (
    parseYouTubeLink(text) !== null ||
    /(^|\s)(https?:\/\/|www\.|([a-z]+\.)?youtube\.com\/|youtu\.be\/)/i.test(
      text,
    )
  );
}

/**
 * The video id in a pasted youtube.com, youtu.be, Shorts or music.youtube.com link, also when the link
 * sits inside shared text ("Listen to this https://youtu.be/…"). Null for anything else, playlists and
 * channels included. Only the id is ever used: nothing fetches the pasted URL.
 */
export function parseYouTubeLink(text: string): string | null {
  for (const word of text.slice(0, MAX_TEXT).split(/\s+/)) {
    const id = word ? idFromUrl(word) : null;
    if (id) return id;
  }
  return null;
}
