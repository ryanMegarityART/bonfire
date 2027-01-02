import type { QueueItemView, Track, Vote } from "@/core";
import type { SheetName } from "@/components/host/host-sheets";
import type { RoomView } from "@/server/service";

const track = (id: string, title: string, artist: string): Track => ({
  provider: "youtube",
  id,
  title,
  artist,
  artworkUrl: null,
});

const item = (
  id: string,
  title: string,
  artist: string,
  addedBy: string,
  score: number,
  yourVote: Vote | 0 = 0,
  yours = false,
): QueueItemView => ({
  id,
  track: track(id, title, artist),
  addedBy,
  score,
  yourVote,
  yours,
});

const QUEUE = [
  item(
    "q1",
    "Sparks Over the Lake (Official Video)",
    "The Night Swims",
    "Ada",
    5,
    1,
  ),
  item("q2", "Marshmallow Weather", "Kindling", "Guest 4", 3),
  item(
    "q3",
    "Everybody Knows the Words to This One Except Me, Live at the Old Boathouse (Remastered)",
    "Long Title and the Overflows",
    "Ben",
    1,
    0,
    true,
  ),
  item("q4", "Low Tide", "Marisol Vega", "Chloe", 0),
  item("q5", "Accordion Hour", "Uncle Pete", "Guest 7", -2, -1),
];

const party: RoomView = {
  code: "KTBMRW",
  version: 12,
  isHost: false,
  you: { name: "Ben", waiting: 1 },
  guests: 9,
  guestList: null,
  started: true,
  paused: false,
  pauseReason: null,
  current: item("q0", "Smoke Signals", "Copper & Pine", "Ada", 0),
  queue: QUEUE,
  notice: null,
  canSearch: false,
  isPlayer: false,
  onScreen: false,
  volume: 100,
  position: null,
  screenLost: false,
};

const host = {
  isHost: true,
  isPlayer: true,
  you: { name: "Host", waiting: 0 },
  guestList: [
    ["Ada", 1],
    ["Ben", 1],
    ["Chloe", 1],
    ["Guest 4", 1],
    ["Bartholomew Longname", 0],
    ["Guest 6", 0],
    ["Guest 7", 1],
    ["Zoë", 0],
    ["Guest 9", 0],
  ].map(([name, waiting], i) => ({
    id: `m${i}`,
    name: String(name),
    waiting: Number(waiting),
    // Chloe's and Guest 7's songs in QUEUE have no up votes.
    withoutVotes: !waiting || name === "Chloe" || name === "Guest 7",
  })),
};

/** What every search finds on these screens. */
export const FOUND = QUEUE.map(({ track }) => track);

/** Made-up parties for /qa/<screen>. */
export const FIXTURES: Record<
  string,
  {
    screen: "host" | "guest" | "join";
    view: RoomView;
    /** The host screen while another tab plays the music. */
    playingElsewhere?: boolean;
    /** The host screen as a phone shows it. */
    isPhone?: boolean;
    /** The sheet open on a phone-sized host screen. */
    sheet?: SheetName;
  }
> = {
  host: { screen: "host", view: { ...party, ...host } },
  "host-elsewhere": {
    screen: "host",
    view: { ...party, ...host },
    playingElsewhere: true,
  },
  "host-start": {
    screen: "host",
    view: { ...party, ...host, started: false, current: null },
  },
  "host-empty": {
    screen: "host",
    view: {
      ...party,
      ...host,
      current: null,
      queue: [],
      guests: 0,
      guestList: [],
    },
  },
  "host-remote": {
    screen: "host",
    view: { ...party, ...host, isPlayer: false, onScreen: true, volume: 60 },
    isPhone: true,
  },
  "host-invite": {
    screen: "host",
    view: { ...party, ...host },
    isPhone: true,
    sheet: "invite",
  },
  "host-tv": {
    screen: "host",
    view: { ...party, ...host },
    isPhone: true,
    sheet: "tv",
  },
  "host-more": {
    screen: "host",
    view: { ...party, ...host },
    isPhone: true,
    sheet: "more",
  },
  "host-add": {
    screen: "host",
    view: { ...party, ...host, canSearch: true },
    isPhone: true,
    sheet: "add",
  },
  "host-new": {
    screen: "host",
    view: {
      ...party,
      ...host,
      started: false,
      current: null,
      queue: [],
      guests: 0,
      guestList: [],
    },
    isPhone: true,
  },
  "guest-search": { screen: "guest", view: { ...party, canSearch: true } },
  join: { screen: "join", view: { ...party, you: null } },
  guest: { screen: "guest", view: party },
  "guest-empty": {
    screen: "guest",
    view: { ...party, started: false, current: null, queue: [] },
  },
};
