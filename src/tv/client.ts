/*
 * The TV page (/tv). It shows a code until the host's phone links it, then plays the party's music in
 * YouTube's own visible player. Nothing needs pressing on the remote, except OK once when the TV will not
 * start sound by itself.
 *
 * Plain DOM, no React: TV browsers are old Chromium (LG webOS 4 is Chromium 53), so this is compiled down
 * to what they run (scripts/tv-script.mjs) and uses no newer APIs. The page's HTML is in ./page.ts.
 */
import { PlaybackController, type PlaybackStatus } from "@/player/playback";
import { sharedPositions, storedPositions } from "@/player/position";
import { loadYouTubeApi, youTubePlayerIn } from "@/player/youtube-player";
import type { RoomView } from "@/server/service";
import { tvApi, TvApiError } from "./api";
import { guests, isOk, nextFocus, spacedScreenCode, spelled } from "./format";

/** The party this TV plays, so a reload carries on. */
const PARTY_KEY = "bonfire:tv-party";
const PAIRING_POLL_MS = 2_000;
const VIEW_POLL_MS = 2_500;
const RETRY_MS = 5_000;
/** Songs listed under "Up next"; the rest are counted. */
const SHOWN_IN_QUEUE = 5;

const $ = (id: string) => document.getElementById(id) as HTMLElement;

function remembered(): string | null {
  try {
    const code = localStorage.getItem(PARTY_KEY);
    return code && /^[A-Z]{6}$/.test(code) ? code : null;
  } catch {
    return null;
  }
}

function remember(code: string | null): void {
  try {
    if (code) localStorage.setItem(PARTY_KEY, code);
    else localStorage.removeItem(PARTY_KEY);
  } catch {
    // Storage refused: a reload shows a new code instead of carrying on.
  }
}

function show(element: HTMLElement, visible: boolean): void {
  if (visible) element.removeAttribute("hidden");
  else element.setAttribute("hidden", "");
}

function setText(id: string, text: string): void {
  const element = $(id);
  if (element.textContent !== text) element.textContent = text;
}

/** Whatever is running now: a pairing loop or a party. Stopping it ends its timers. */
let stopCurrent: () => void = () => {};

function switchTo(start: (isStopped: () => boolean) => () => void): void {
  stopCurrent();
  let stopped = false;
  const stop = start(() => stopped);
  stopCurrent = () => {
    stopped = true;
    stop();
  };
}

/** Shows the code this screen waits with, and its QR code. */
function showPairCode(code: string): void {
  setText("pair-code", spacedScreenCode(code));
  $("pair-code").setAttribute("aria-label", `Code ${spelled(code)}`);
  const qr = $("pair-qr") as HTMLImageElement;
  const src = `/api/qr?path=${encodeURIComponent(`/link/${code}`)}`;
  if (qr.getAttribute("src") !== src) qr.setAttribute("src", src);
  setText("pair-status", "Waiting for your phone…");
}

/** Shows party `code` as `view` has it: what plays, the way in for guests, and what is next. */
function renderParty(code: string, view: RoomView): void {
  show($("pair"), false);
  show($("play"), true);
  const qr = $("join-qr");
  const src = `/api/qr?path=${encodeURIComponent(`/room/${code}`)}`;
  if (qr.getAttribute("src") !== src) {
    qr.setAttribute("src", src);
    setText("join-code", code);
    $("join-code").setAttribute("aria-label", `Party code ${spelled(code)}`);
  }
  setText("guests", guests(view.guests));
  const { current } = view;
  show($("now-label"), Boolean(current));
  setText("now-label", view.paused ? "Paused" : "Now playing");
  setText(
    "now-title",
    current
      ? current.track.title
      : view.started
        ? "The queue is empty"
        : "Ready when the host is",
  );
  setText(
    "now-by",
    current
      ? `${current.track.artist ? `${current.track.artist}, ` : ""}added by ${current.addedBy}`
      : view.started
        ? "Scan the code to add a song. It plays straight away."
        : "Scan the code to add songs. The host starts the music from their phone.",
  );
  const list = $("queue");
  const items = view.queue.slice(0, SHOWN_IN_QUEUE);
  while (list.firstChild) list.removeChild(list.firstChild);
  for (const item of items) {
    const li = document.createElement("li");
    const title = document.createElement("span");
    title.className = "song";
    title.textContent = item.track.title;
    const by = document.createElement("span");
    by.className = "by";
    by.textContent = `added by ${item.addedBy}`;
    li.appendChild(title);
    li.appendChild(by);
    list.appendChild(li);
  }
  const more = view.queue.length - items.length;
  setText(
    "queue-more",
    view.queue.length === 0
      ? "Nothing waiting yet."
      : more > 0
        ? `and ${more} more`
        : "",
  );
}

/**
 * Shows a code and waits for the host's phone; `note` says why, when the music has just left, and then the
 * old pairing (still linked to that party) is not asked about: a new code is.
 */
function pairing(note: string | null): void {
  switchTo((isStopped) => {
    show($("play"), false);
    show($("pair"), true);
    const noteElement = $("pair-note");
    noteElement.textContent = note ?? "";
    show(noteElement, Boolean(note));
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = (work: () => void, ms: number) => {
      clearTimeout(timer);
      if (!isStopped()) timer = setTimeout(work, ms);
    };

    const fresh = () => {
      tvApi.pair().then(
        (state) => {
          if (isStopped()) return;
          if (state.state === "waiting") showPairCode(state.code);
          later(check, PAIRING_POLL_MS);
        },
        () => {
          setText("pair-status", "Can't reach Bonfire. Trying again…");
          later(fresh, RETRY_MS);
        },
      );
    };

    const check = () => {
      tvApi.pairing().then(
        (state) => {
          if (isStopped()) return;
          if (state.state === "linked") {
            remember(state.room);
            party(state.room);
          } else {
            showPairCode(state.code);
            later(check, PAIRING_POLL_MS);
          }
        },
        (error: unknown) => {
          // The code ran out: show the next one, with nothing to press.
          if (error instanceof TvApiError && error.status === 404) fresh();
          else {
            setText("pair-status", "Can't reach Bonfire. Trying again…");
            later(check, RETRY_MS);
          }
        },
      );
    };

    // On opening, this screen may hold a code already (a reload) or have just been linked: ask first.
    if (note) fresh();
    else check();
    return () => clearTimeout(timer);
  });
}

/** Plays party `code` for as long as this TV is its player. */
function party(code: string): void {
  switchTo((isStopped) => {
    let latest: RoomView | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let playback: PlaybackController | null = null;

    const leave = (note: string) => {
      remember(null);
      pairing(note);
    };

    const startPlayer = () => {
      playback = new PlaybackController({
        createPlayer: youTubePlayerIn($("player")),
        positions: sharedPositions(
          storedPositions(code),
          () => (latest ? latest.position : null),
          (itemId, seconds, duration) => {
            tvApi
              .player(code, { type: "position", itemId, seconds, duration })
              .catch(() => {});
          },
        ),
        advance: (itemId, reason) =>
          tvApi.player(code, { type: "advance", itemId, reason }).then(
            () => true,
            () => false,
          ),
        setPaused: (paused) => {
          tvApi.player(code, { type: "pause", paused }).catch(() => {});
        },
        onStatus: status,
      });
      resumeHandler = () => {
        if (playback) playback.resume();
      };
    };

    const poll = () => {
      clearTimeout(timer);
      tvApi.view(code, latest ? latest.version : undefined).then(
        (view) => {
          if (isStopped()) return;
          setText("connection", "");
          if (view) {
            if (!view.isPlayer)
              return leave(
                "The music moved to another screen. To bring it back, scan this code with the host's phone.",
              );
            latest = view;
            renderParty(code, view);
            if (!playback) startPlayer();
            if (playback) playback.sync(view);
          }
          timer = setTimeout(poll, VIEW_POLL_MS);
        },
        (error: unknown) => {
          if (isStopped()) return;
          if (
            error instanceof TvApiError &&
            error.status === 404 &&
            error.code === "no-room"
          )
            return leave(
              "That party is over. To play another, scan this code with the host's phone.",
            );
          setText("connection", "Connection lost. Trying again…");
          timer = setTimeout(poll, RETRY_MS);
        },
      );
    };

    setText("pair-status", "Finding the party…");
    loadYouTubeApi().catch(() => {});
    keepAwake();
    poll();
    return () => {
      clearTimeout(timer);
      if (playback) playback.destroy();
      playback = null;
      resumeHandler = null;
      status({ kind: "idle" });
    };
  });
}

/** What the player needs the room to know: one large button when the TV wants a press for sound. */
let resumeHandler: (() => void) | null = null;

function status(next: PlaybackStatus): void {
  const tap = $("tap");
  const needsTap = next.kind === "needs-tap";
  const wasShown = !tap.hasAttribute("hidden");
  show(tap, needsTap);
  if (needsTap && !wasShown) $("tap-button").focus();
  setText(
    "status",
    next.kind === "loading"
      ? "Starting the song…"
      : next.kind === "unplayable"
        ? "This one can't be played here. Moving on…"
        : next.kind === "broken"
          ? next.message
          : "",
  );
}

let wakeLock: { release(): Promise<void> } | null = null;

/** Asks the TV not to dim while the party plays, where the browser can. */
function keepAwake(): void {
  const nav = navigator as Navigator & {
    wakeLock?: {
      request(type: "screen"): Promise<{ release(): Promise<void> }>;
    };
  };
  if (!nav.wakeLock || wakeLock || document.hidden) return;
  nav.wakeLock.request("screen").then(
    (lock) => {
      wakeLock = lock;
      (lock as unknown as EventTarget).addEventListener("release", () => {
        wakeLock = null;
      });
    },
    () => {},
  );
}

function focusables(): HTMLElement[] {
  const all = document.querySelectorAll<HTMLElement>("button, a[href]");
  const visible: HTMLElement[] = [];
  for (let i = 0; i < all.length; i++)
    if (all[i].offsetParent !== null) visible.push(all[i]);
  return visible;
}

function onKey(event: KeyboardEvent): void {
  if (isOk(event.key, event.keyCode) && !$("tap").hasAttribute("hidden")) {
    event.preventDefault();
    if (resumeHandler) resumeHandler();
    return;
  }
  const list = focusables();
  const index = nextFocus(
    event.key,
    list.indexOf(document.activeElement as HTMLElement),
    list.length,
  );
  if (index === null) return;
  event.preventDefault();
  list[index].focus();
}

/** A made-up state for /qa/tv-*, shown without the network or a player. */
export interface TvFixture {
  /** The waiting screen with this code, and a note above it when given. */
  pair?: { code: string; note?: string };
  /** The playing screen, as this party looks. */
  party?: { code: string; view: RoomView; needsTap?: boolean };
}

function showFixture(fixture: TvFixture): void {
  if (fixture.pair) {
    showPairCode(fixture.pair.code);
    const note = $("pair-note");
    note.textContent = fixture.pair.note ?? "";
    show(note, Boolean(fixture.pair.note));
  }
  if (fixture.party) {
    renderParty(fixture.party.code, fixture.party.view);
    status({ kind: fixture.party.needsTap ? "needs-tap" : "playing" });
  }
}

/** Starts the page. */
export function start(): void {
  document.addEventListener("keydown", onKey);
  document.addEventListener("visibilitychange", keepAwake);
  $("tap-button").addEventListener("click", () => {
    if (resumeHandler) resumeHandler();
  });
  const fixture = (window as { bonfireTvFixture?: TvFixture }).bonfireTvFixture;
  if (fixture) return showFixture(fixture);
  const code = remembered();
  if (code) party(code);
  else pairing(null);
}
