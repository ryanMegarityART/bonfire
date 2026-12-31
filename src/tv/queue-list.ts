import type { QueueItemView } from "@/core";

/** What a row shows; a row is redrawn only when this changes (a vote alone does not change it). */
const rowKey = ({ track, addedBy }: QueueItemView): string =>
  JSON.stringify([track.title, track.artist, track.artworkUrl, addedBy]);

/**
 * YouTube answers for a missing thumbnail with a grey picture this wide (the real ones are 320), which the
 * browser reports as loaded.
 */
const MISSING_PICTURE_WIDTH = 120;

function span(className: string, text: string): HTMLSpanElement {
  const element = document.createElement("span");
  element.className = className;
  element.textContent = text;
  return element;
}

/** The song's picture over the note drawn by CSS, which is left showing when the picture is missing or fails. */
function cover(artworkUrl: string | null): HTMLElement {
  const box = span("cover", "");
  if (!artworkUrl) return box;
  const picture = document.createElement("img");
  const drop = () => {
    if (picture.parentNode) picture.parentNode.removeChild(picture);
  };
  picture.alt = "";
  picture.onerror = drop;
  picture.onload = () => {
    if (picture.naturalWidth <= MISSING_PICTURE_WIDTH) drop();
  };
  picture.src = artworkUrl;
  box.appendChild(picture);
  return box;
}

function row({ track, addedBy }: QueueItemView): HTMLLIElement {
  const li = document.createElement("li");
  li.appendChild(cover(track.artworkUrl));
  const text = document.createElement("div");
  text.className = "row-text";
  text.appendChild(span("song", track.title));
  const by = document.createElement("span");
  by.className = "by";
  // Two parts, so a long artist is cut short and who added the song still shows.
  if (track.artist) by.appendChild(span("artist", track.artist));
  by.appendChild(
    span("adder", `${track.artist ? ", " : ""}added by ${addedBy}`),
  );
  text.appendChild(by);
  li.appendChild(text);
  return li;
}

/**
 * Draws waiting songs into `list`: cover, title, artist and who added it, as the phones show them. Rows whose
 * song is unchanged keep their elements between calls, also when they move, so pictures never flicker.
 */
export function queueList(
  list: HTMLElement,
): (items: readonly QueueItemView[]) => void {
  let rows: Record<string, { key: string; element: HTMLLIElement }> = {};
  return (items) => {
    const next: typeof rows = {};
    items.forEach((item, index) => {
      const key = rowKey(item);
      const old = rows[item.id];
      const element = old && old.key === key ? old.element : row(item);
      next[item.id] = { key, element };
      const there = list.children[index] || null;
      if (there !== element) list.insertBefore(element, there);
    });
    while (list.children.length > items.length)
      list.removeChild(list.lastChild as Node);
    rows = next;
  };
}
