import { describe, expect, it } from "vitest";
import {
  applyCommand,
  checkMayRejoin,
  guestsWithoutSongs,
  guestsWithoutVotes,
  hasVotes,
  join,
  MAX_MEMBERS,
  MAX_QUEUE,
  MAX_WAITING_PER_GUEST,
  newParty,
  REJOIN_WAIT_MS,
  sizeOf,
  viewFor,
  withoutScreen,
  type Party,
  type PartyCommand,
} from "./party";
import { testTrack } from "./testing";

const NOW = 1_000;

/** Runs commands in order, each as [member, command]. */
function run(party: Party, ...steps: [string, PartyCommand][]): Party {
  return steps.reduce((p, [who, c]) => applyCommand(p, who, c, NOW), party);
}
const add = (name: string): PartyCommand => ({
  type: "add",
  itemId: name,
  track: testTrack(name),
});
const vote = (itemId: string, v: 1 | -1 | 0): PartyCommand => ({
  type: "vote",
  itemId,
  vote: v,
});
const advance = (
  itemId: string,
  reason: "ended" | "skipped" | "unplayable" = "ended",
): PartyCommand => ({ type: "advance", itemId, reason });

/** A party with a host "h" and guests "a" and "b". */
function party(): Party {
  return join(join(newParty("BCDFGH", "h"), "a", "Ada"), "b", "");
}
const order = (p: Party) => viewFor(p, 0, "a").queue.map((i) => i.id);

describe("ordering", () => {
  it("plays oldest first when nobody votes", () => {
    const p = run(party(), ["a", add("x")], ["b", add("y")], ["a", add("z")]);
    expect(order(p)).toEqual(["x", "y", "z"]);
  });

  it("puts the highest score first, then the oldest", () => {
    const p = run(
      party(),
      ["a", add("x")],
      ["b", add("y")],
      ["a", add("z")],
      ["a", vote("z", 1)],
      ["b", vote("y", 1)],
      ["b", vote("x", -1)],
    );
    expect(order(p)).toEqual(["y", "z", "x"]);
  });

  it("never moves the playing song, whatever the votes", () => {
    const p = run(
      party(),
      ["a", add("x")],
      ["h", { type: "start" }],
      ["b", add("y")],
      ["a", vote("y", 1)],
      ["b", vote("y", 1)],
    );
    expect(p.current?.id).toBe("x");
    expect(() => run(p, ["a", vote("x", -1)])).toThrow(/left the queue/);
  });
});

describe("votes", () => {
  const p = run(party(), ["a", add("x")]);
  const score = (q: Party) => viewFor(q, 0, "a").queue[0].score;

  it("counts one vote per person, which they can change or take back", () => {
    const once = run(p, ["a", vote("x", 1)]);
    expect(score(once)).toBe(1);
    expect(run(once, ["a", vote("x", 1)])).toBe(once);
    expect(score(run(once, ["b", vote("x", 1)]))).toBe(2);
    expect(score(run(once, ["a", vote("x", -1)]))).toBe(-1);
    expect(score(run(once, ["a", vote("x", 0)]))).toBe(0);
  });

  it("shows each person their own vote only", () => {
    const q = run(p, ["a", vote("x", -1)]);
    expect(viewFor(q, 0, "a").queue[0].yourVote).toBe(-1);
    expect(viewFor(q, 0, "b").queue[0].yourVote).toBe(0);
  });

  it("needs a member", () => {
    expect(() => run(p, ["stranger", vote("x", 1)])).toThrow(/Join the party/);
  });
});

describe("limits", () => {
  it("lets a guest have only so many songs waiting, until one plays", () => {
    let p = party();
    for (let i = 0; i < MAX_WAITING_PER_GUEST; i++)
      p = run(p, ["a", add(`s${i}`)]);
    expect(() => run(p, ["a", add("more")])).toThrow(/songs waiting/);
    expect(run(p, ["b", add("more")]).queue).toHaveLength(
      MAX_WAITING_PER_GUEST + 1,
    );
    p = run(p, ["h", { type: "start" }], ["a", add("more")]);
    expect(p.queue).toHaveLength(MAX_WAITING_PER_GUEST);
  });

  it("does not limit the host, except by the size of the queue", () => {
    let p = party();
    for (let i = 0; i < MAX_QUEUE; i++) p = run(p, ["h", add(`s${i}`)]);
    expect(() => run(p, ["h", add("more")])).toThrow(/queue is full/);
  });

  it("refuses a song that is waiting or playing, and allows it once it has gone", () => {
    const again: PartyCommand = {
      type: "add",
      itemId: "again",
      track: testTrack("x"),
    };
    const waiting = run(party(), ["a", add("x")]);
    expect(() => run(waiting, ["b", again])).toThrow(/already in the queue/);
    const playing = run(waiting, ["h", { type: "start" }]);
    expect(() => run(playing, ["b", again])).toThrow(/playing right now/);
    const gone = run(playing, ["h", advance("x")]);
    expect(run(gone, ["b", again]).current?.id).toBe("again");
  });

  it("caps the number of people", () => {
    let p = newParty("BCDFGH", "h");
    for (let i = 1; i < MAX_MEMBERS; i++) p = join(p, `g${i}`, "");
    expect(() => join(p, "late", "")).toThrow(/full/);
  });
});

describe("names", () => {
  it("numbers guests who give none", () => {
    expect(party().members.map((m) => m.name)).toEqual([
      "Host",
      "Ada",
      "Guest 2",
    ]);
  });

  it("tidies names and refuses unusable ones", () => {
    const named = (name: string) =>
      join(newParty("BCDFGH", "h"), "a", name).members[1].name;
    expect(named("  Zoë   O'Neil ")).toBe("Zoë O'Neil");
    expect(() => named("x".repeat(21))).toThrow(/at most/);
    expect(() => named("<b>")).toThrow(/letters/);
    expect(() => named("HOST")).toThrow(/kept for the host/);
  });
});

describe("host-only actions", () => {
  const p = run(
    party(),
    ["a", add("x")],
    ["a", add("y")],
    ["h", { type: "start" }],
  );
  it.each<PartyCommand>([
    { type: "start" },
    { type: "pause", paused: true },
    advance("x", "skipped"),
    advance("x"),
    { type: "remove", itemId: "y" },
  ])("refuses a guest's $type, and a stranger's", (command) => {
    expect(() => run(p, ["a", command])).toThrow(/Only the host/);
    expect(() => run(p, ["stranger", command])).toThrow(/Join the party/);
  });

  it("lets the host pause, resume and remove", () => {
    const paused = run(p, ["h", { type: "pause", paused: true }]);
    expect(paused.paused).toBe(true);
    expect(run(paused, ["h", { type: "pause", paused: false }]).paused).toBe(
      false,
    );
    expect(run(p, ["h", { type: "remove", itemId: "y" }]).queue).toEqual([]);
  });

  it("resumes a pause made for a reason only when asked about that reason", () => {
    const away = run(p, ["h", { type: "pause", paused: true, reason: "away" }]);
    expect(viewFor(away, 0, "a").pauseReason).toBe("away");
    const back = run(away, [
      "h",
      { type: "pause", paused: false, reason: "away" },
    ]);
    expect(back.paused).toBe(false);
    expect(viewFor(back, 0, "a").pauseReason).toBeNull();

    // The host chose this pause: coming back to the page leaves it alone.
    const chosen = run(p, ["h", { type: "pause", paused: true }]);
    expect(
      run(chosen, ["h", { type: "pause", paused: false, reason: "away" }]),
    ).toBe(chosen);
    expect(viewFor(chosen, 0, "a").pauseReason).toBeNull();
    // A later pause report does not turn an away pause into the host's.
    expect(run(away, ["h", { type: "pause", paused: true }])).toBe(away);
    // The host's own Resume works whatever the reason.
    const failing = run(p, [
      "h",
      { type: "pause", paused: true, reason: "failing" },
    ]);
    expect(run(failing, ["h", { type: "pause", paused: false }])).toMatchObject(
      { paused: false, pauseReason: null },
    );
  });
});

describe("advancing", () => {
  const p = run(
    party(),
    ["a", add("x")],
    ["a", add("y")],
    ["b", add("z")],
    ["h", { type: "start" }],
  );

  it("waits for the host before playing anything", () => {
    expect(run(party(), ["a", add("x")]).current).toBeNull();
    expect(p.current?.id).toBe("x");
  });

  it("moves one song on, however often the same end is reported", () => {
    const next = run(p, ["h", advance("x")]);
    expect(next.current?.id).toBe("y");
    expect(run(next, ["h", advance("x")])).toBe(next);
    expect(run(next, ["h", advance("x", "skipped")])).toBe(next);
  });

  it("starts the next song unpaused", () => {
    const paused = run(p, ["h", { type: "pause", paused: true }]);
    expect(run(paused, ["h", advance("x", "skipped")]).paused).toBe(false);
  });

  it("goes quiet at the end, then plays the next song added", () => {
    const quiet = run(
      p,
      ["h", advance("x")],
      ["h", advance("y")],
      ["h", advance("z")],
    );
    expect(quiet.current).toBeNull();
    expect(run(quiet, ["a", add("w")]).current?.id).toBe("w");
  });

  it("says which song could not be played", () => {
    expect(run(p, ["h", advance("x", "unplayable")]).notice).toEqual({
      itemId: "x",
      kind: "unplayable",
      title: "Song x",
      at: NOW,
    });
    expect(run(p, ["h", advance("x")]).notice).toBeNull();
  });
});

describe("viewFor", () => {
  it("names people but never sends member ids", () => {
    const p = run(
      join(newParty("BCDFGH", "host-secret"), "guest-secret", "Ada"),
      ["guest-secret", add("x")],
      ["guest-secret", vote("x", 1)],
    );
    const view = viewFor(p, 3, "guest-secret");
    expect(JSON.stringify(view)).not.toMatch(/secret/);
    expect(view.queue[0]).toMatchObject({ addedBy: "Ada", yours: true });
    expect(view).toMatchObject({ isHost: false, guests: 1, version: 3 });
    expect(viewFor(p, 3, "host-secret").isHost).toBe(true);
    expect(viewFor(p, 3, null)).toMatchObject({ isHost: false, you: null });
  });
});

describe("removing a guest", () => {
  const remove = (memberId: string): PartyCommand => ({
    type: "remove-guest",
    memberId,
  });

  it("takes their waiting songs and votes along, but not the song playing", () => {
    const p = run(
      party(),
      ["a", add("x")],
      ["h", { type: "start" }],
      ["a", add("y")],
      ["b", add("z")],
      ["a", vote("z", 1)],
      ["b", vote("z", 1)],
      ["h", remove("a")],
    );
    expect(p.members.map((m) => m.id)).toEqual(["h", "b"]);
    expect(p.current?.id).toBe("x");
    expect(p.queue.map((i) => [i.id, i.votes])).toEqual([["z", { b: 1 }]]);
    expect(viewFor(p, 0, "a").you).toBeNull();
    expect(() => run(p, ["a", add("w")])).toThrow("Join the party first.");
  });

  it("keeps that seat out for a while, and nobody else", () => {
    const p = run(party(), ["h", remove("a")]);
    const tryAgain = (who: string | null, at: number) => () =>
      checkMayRejoin(p, who, at);
    expect(tryAgain("a", NOW + REJOIN_WAIT_MS - 1)).toThrow(/took you out/);
    expect(tryAgain("a", NOW + REJOIN_WAIT_MS)).not.toThrow();
    for (const other of ["b", "new", null])
      expect(tryAgain(other, NOW)).not.toThrow();
    // Old removals are forgotten when the next one is noted, so the party does not grow.
    const later = applyCommand(p, "h", remove("b"), NOW + REJOIN_WAIT_MS);
    expect(later.removed?.map((r) => r.id)).toEqual(["b"]);
  });

  it("is for the host only, and never removes the host", () => {
    const p = party();
    expect(() => run(p, ["a", remove("b")])).toThrow("Only the host");
    expect(run(p, ["h", remove("h")])).toBe(p);
    expect(run(p, ["h", remove("nobody")])).toBe(p);
  });

  it("takes out everyone nobody else voted for at once, and keeps nobody out", () => {
    const all = { type: "remove-guests-without-votes" } as const;
    let p = party();
    for (const id of ["c", "d", "e", "f"]) p = join(p, id, "");
    p = run(
      p,
      ["a", add("playing")],
      ["h", { type: "start" }],
      ["b", add("liked")],
      ["c", add("own")],
      ["d", add("disliked")],
      ["b", add("plain")],
      ["h", vote("liked", 1)],
      ["c", vote("own", 1)],
      ["b", vote("disliked", -1)],
      ["e", vote("liked", 1)],
    );
    expect(() => run(p, ["a", all])).toThrow("Only the host");
    // a's song is playing and someone likes one of b's. The others: an own vote, a down vote, no songs.
    const going = guestsWithoutVotes(p).map((m) => m.id);
    expect(going).toEqual(["c", "d", "e", "f"]);
    expect(
      viewFor(p, 0, "h")
        .guestList!.filter((g) => g.withoutVotes)
        .map((g) => g.id),
    ).toEqual(going);
    const after = run(p, ["h", all]);
    expect(after.members.map((m) => m.id)).toEqual(["h", "a", "b"]);
    expect(after.queue.map((i) => [i.id, i.votes])).toEqual([
      ["liked", { h: 1 }],
      ["plain", {}],
    ]);
    expect(() => checkMayRejoin(after, "c", NOW)).not.toThrow();
    expect(run(after, ["h", all])).toBe(after);
  });

  it("shows the guest list, with ids, to the host alone", () => {
    const p = run(party(), ["a", add("x")]);
    expect(viewFor(p, 0, "h").guestList).toEqual([
      { id: "a", name: "Ada", waiting: 1, withoutVotes: true },
      { id: "b", name: "Guest 2", waiting: 0, withoutVotes: true },
    ]);
    const playing = viewFor(run(p, ["h", { type: "start" }]), 0, "h");
    expect(playing.guestList![0]).toMatchObject({
      waiting: 0,
      withoutVotes: false,
    });
    expect(viewFor(p, 0, "a").guestList).toBeNull();
    expect(viewFor(p, 0, null).guestList).toBeNull();
  });
});

it("knows which guests have a song or a vote in play", () => {
  const free = (p: Party) => guestsWithoutSongs(p).map((m) => m.id);
  expect(free(party())).toEqual(["a", "b"]);
  const p = run(party(), ["a", add("x")]);
  expect(free(p)).toEqual(["b"]);
  expect(free(run(p, ["h", { type: "start" }]))).toEqual(["b"]);
  expect(hasVotes(p, "b")).toBe(false);
  expect(hasVotes(run(p, ["b", vote("x", -1)]), "b")).toBe(true);
});

it("sizes a party by its guests and songs", () => {
  const fresh = newParty("BCDFGH", "h");
  expect(sizeOf(run(fresh, ["h", { type: "start" }]))).toBe(0);
  const p = run(join(fresh, "a", ""), ["h", add("x")], ["a", add("y")]);
  expect(sizeOf(p)).toBe(3);
  expect(sizeOf(run(p, ["h", { type: "start" }]))).toBe(3);
});

describe("a linked screen", () => {
  const started = () =>
    run(party(), ["a", add("x")], ["a", add("y")], ["h", { type: "start" }]);
  const toScreen = (id: string | null): PartyCommand => ({
    type: "move-player",
    screenId: id,
  });

  it("is where the music plays once the host links it, and only the host can", () => {
    const p = started();
    expect(p.screen).toBeUndefined();
    expect(viewFor(p, 0, "h")).toMatchObject({
      isPlayer: true,
      onScreen: false,
    });
    expect(() => run(p, ["a", toScreen("tv")])).toThrow(/Only the host/);
    const linked = run(p, ["h", toScreen("tv")]);
    expect(linked.screen).toEqual({ id: "tv" });
    expect(viewFor(linked, 0, "h")).toMatchObject({
      isHost: true,
      isPlayer: false,
      onScreen: true,
    });
    expect(viewFor(linked, 0, null, "tv")).toMatchObject({
      isHost: false,
      isPlayer: true,
      you: null,
      guestList: null,
    });
    expect(viewFor(linked, 0, "a", "old-tv").isPlayer).toBe(false);
    // Linking the same screen again changes nothing.
    expect(run(linked, ["h", toScreen("tv")])).toBe(linked);
  });

  it("reports ends and pauses, but cannot do what members do", () => {
    const linked = run(started(), ["h", toScreen("tv")]);
    const paused = run(linked, ["tv", { type: "pause", paused: true }]);
    expect(paused.paused).toBe(true);
    const next = run(paused, ["tv", advance("x")]);
    expect(next.current?.id).toBe("y");
    expect(() => run(linked, ["tv", add("z")])).toThrow(/Join the party/);
    expect(() => run(linked, ["tv", vote("y", 1)])).toThrow(/Join the party/);
    expect(() => run(linked, ["tv", { type: "start" }])).toThrow(
      /Join the party/,
    );
    expect(() => run(linked, ["tv", toScreen(null)])).toThrow(/Join the party/);
    expect(() => run(linked, ["a", advance("x")])).toThrow(/Only the host/);
  });

  it("loses the music when the host moves it back or to another screen", () => {
    const linked = run(started(), ["h", toScreen("tv")]);
    const moved = run(linked, ["h", toScreen("tv2")]);
    expect(() => run(moved, ["tv", advance("x")])).toThrow(/Join the party/);
    expect(viewFor(moved, 0, null, "tv").isPlayer).toBe(false);
    const back = run(moved, ["h", toScreen(null)]);
    expect(back.screen).toBeNull();
    expect(viewFor(back, 0, "h").isPlayer).toBe(true);
    expect(viewFor(back, 0, null, "tv2").isPlayer).toBe(false);
  });

  it("carries on playing on the TV when the phone paused only by leaving the page", () => {
    const away = run(started(), [
      "h",
      { type: "pause", paused: true, reason: "away" },
    ]);
    expect(run(away, ["h", toScreen("tv")])).toMatchObject({
      paused: false,
      pauseReason: null,
    });
    const chosen = run(started(), ["h", { type: "pause", paused: true }]);
    expect(run(chosen, ["h", toScreen("tv")]).paused).toBe(true);
  });

  it("lets the screen that plays let go, and no other", () => {
    const linked = run(started(), ["h", toScreen("tv")]);
    expect(withoutScreen(linked, "tv").screen).toBeNull();
    expect(withoutScreen(linked, "old-tv")).toBe(linked);
    expect(withoutScreen(linked, null)).toBe(linked);
    expect(withoutScreen(started(), "tv").screen).toBeUndefined();
  });

  it("keeps the volume between 0 and 100, for the host only", () => {
    const p = started();
    expect(viewFor(p, 0, "a").volume).toBe(100);
    const volume = (level: number): PartyCommand => ({
      type: "volume",
      level,
    });
    expect(run(p, ["h", volume(40)]).volume).toBe(40);
    expect(run(p, ["h", volume(-5)]).volume).toBe(0);
    expect(run(p, ["h", volume(250)])).toBe(p);
    expect(run(p, ["h", volume(33.4)]).volume).toBe(33);
    expect(() => run(p, ["a", volume(10)])).toThrow(/Only the host/);
  });
});
