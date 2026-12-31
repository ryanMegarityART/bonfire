// @vitest-environment jsdom
import { beforeEach, expect, it } from "vitest";
import type { QueueItemView } from "@/core";
import { queueList } from "./queue-list";

const item = (
  id: string,
  track: Partial<QueueItemView["track"]> = {},
  rest: Partial<QueueItemView> = {},
): QueueItemView => ({
  id,
  track: {
    provider: "youtube",
    id,
    title: `Title ${id}`,
    artist: `Artist ${id}`,
    artworkUrl: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
    ...track,
  },
  addedBy: "Ada",
  score: 0,
  yourVote: 0,
  yours: false,
  ...rest,
});

let list: HTMLElement;
let draw: ReturnType<typeof queueList>;
const rows = () => Array.from(list.children) as HTMLElement[];
const picture = (row: HTMLElement) => row.querySelector("img");

beforeEach(() => {
  list = document.createElement("ol");
  draw = queueList(list);
});

it("shows the cover, title, artist and who added it", () => {
  draw([item("a")]);
  const [row] = rows();
  expect(picture(row)!.src).toBe("https://i.ytimg.com/vi/a/mqdefault.jpg");
  expect(row.textContent).toBe("Title aArtist a, added by Ada");
});

it("leaves out an artist nobody knows", () => {
  draw([item("a", { artist: "" })]);
  expect(rows()[0].textContent).toBe("Title aadded by Ada");
});

it("treats text and addresses as plain values, never as HTML", () => {
  draw([
    item("a", {
      title: "<img src=x>",
      artworkUrl: 'https://example.test/"><script>',
    }),
  ]);
  expect(list.querySelectorAll("img")).toHaveLength(1);
  expect(list.querySelector("script")).toBeNull();
  expect(rows()[0].textContent).toContain("<img src=x>");
});

it("keeps an empty cover box when there is no picture, it fails, or YouTube sends its grey one", () => {
  draw([item("none", { artworkUrl: null }), item("broken"), item("grey")]);
  const [none, broken, grey] = rows();
  expect(picture(none)).toBeNull();
  picture(broken)!.dispatchEvent(new Event("error"));
  Object.defineProperty(picture(grey)!, "naturalWidth", { value: 120 });
  picture(grey)!.dispatchEvent(new Event("load"));
  for (const row of [none, broken, grey]) {
    expect(picture(row)).toBeNull();
    expect(row.querySelector(".cover")).not.toBeNull();
  }
});

it("keeps a real picture once it has loaded", () => {
  draw([item("a")]);
  const image = picture(rows()[0])!;
  Object.defineProperty(image, "naturalWidth", { value: 320 });
  image.dispatchEvent(new Event("load"));
  expect(picture(rows()[0])).toBe(image);
});

it("keeps the same elements when votes change or songs move, and drops those that left", () => {
  draw([item("a"), item("b"), item("c")]);
  const [a, b, c] = rows();
  draw([item("c", {}, { score: 3 }), item("a"), item("b")]);
  expect(rows()).toEqual([c, a, b]);
  expect(rows()[0]).toBe(c);
  draw([item("b"), item("d")]);
  expect(rows()).toHaveLength(2);
  expect(rows()[0]).toBe(b);
  draw([]);
  expect(rows()).toHaveLength(0);
});

it("redraws a row whose song has changed", () => {
  draw([item("a")]);
  const [before] = rows();
  draw([item("a", { title: "New" })]);
  expect(rows()).toHaveLength(1);
  expect(rows()[0]).not.toBe(before);
  expect(rows()[0].textContent).toContain("New");
});
