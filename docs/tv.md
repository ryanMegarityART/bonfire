# The TV page (`/tv`)

A TV opens `/tv` and shows a QR code and a 6-digit code, marked as being for the host: nothing to type
or press on the remote. The host scans it with the phone that started the party (or types the code
under **Play on a TV or laptop**), confirms on the phone, and the TV plays the party's music from where
it was, still playing if it was playing before the camera opened. A phone with no party that scans it
starts one; a guest's phone is sent back to its party to add songs. The TV also shows the party's own
code for guests and what is next.

**Show a new code** is on the TV at all times (beside the party's name while it plays, where a second
press confirms it). It lets go of the party, whose music goes back to the host's phone, and shows a
fresh code, also when the party has ended or cannot be reached. A TV left waiting asks for news every
2 seconds for 5 minutes, then every 10 seconds; after an hour it stops and shows **Press OK to show a
code**.

## Built for old TV browsers

The rest of the app needs Chrome 111 or newer (Next 16's floor, and Tailwind 4 needs cascade layers).
TV browsers are much older, so `/tv` is a route that returns plain HTML (`src/tv/page.ts`) with one
inline script (`src/tv/client.ts`, bundled by `scripts/tv-script.mjs` with esbuild for **Chromium 53**).
It shares the player code with the host page (`src/player`). A test fails when the committed bundle is
stale or uses syntax or APIs newer than that.

| TV                    | Engine by year (vendor's tables)                                                                     | Covered      |
| --------------------- | ---------------------------------------------------------------------------------------------------- | ------------ |
| Samsung (Tizen)       | 2017 Chromium 47, 2018 56, 2019 63, 2020 69, 2021 76, 2022 85, 2023 94, 2024 108, 2025 120, 2026 130 | 2018 onwards |
| LG (webOS)            | webOS 4 (2018–19) Chromium 53, 5 (2020) 68, 6 (2021) 79, 22: 87, 23: 94, 24: 108                     | 2018 onwards |
| Amazon Fire TV (Silk) | Chromium-based, updated through the Appstore; version not published                                  | current Silk |

Sources: Samsung's [web engine specifications](https://developer.samsung.com/smarttv/develop/specifications/web-engine-specifications.html),
LG's [web engine page](https://webostv.developer.lge.com/develop/specifications/web-api-and-web-engine)
(webOS 4 and 5 rows not seen directly), [Silk's user agent](https://docs.aws.amazon.com/silk/latest/developerguide/user-agent.html).
Firefox for Fire TV ended in 2021. These are the app engines; whether each TV's own browser app runs
the same version is not documented.

What that means in the code: flexbox without `gap`, no `aspect-ratio`, `inset`, `:focus-visible`,
cascade layers or newer colour functions; no `replaceChildren`, `append`, `AbortSignal.timeout`,
`AbortController`, optional chaining at run time. Sizes follow the screen height (1rem is 2.2vh), so a
browser that reports 960x540, 1280x720 or 1920x1080 shows the same picture, readable from three
metres, and everything keeps 5% clear of each edge for TVs that crop.

The remote: arrow keys move between buttons (also the old `Up`/`Down` key names), OK or Enter presses.
The only button is **Press OK to start the sound**, shown and focused when the TV will not start sound
by itself; OK works wherever the focus is.

The queue shows each song's cover, title, artist and who added it, like the phones (`src/tv/queue-list.ts`).
A missing, broken or grey "no such picture" thumbnail leaves a music note. Rows keep their elements between
polls, so pictures do not flicker.

## The fire

Low flames and embers along the bottom 16% of the playing screen (`src/tv/fire-markup.ts` is what it looks
like, `src/tv/fire.ts` when it burns). It is ambience, so everything else comes first:

- **Only in spare room.** It is measured against the text above it whenever the page changes: the part under
  the player goes out when a long title and a notice need the space, the part under the queue with 4 songs
  waiting. It is never over YouTube's player (and sits behind everything, `z-index: -1`).
- **It says only what the page knows.** It burns while a song plays, rests as embers and a dim glow while
  paused or empty, and lifts for 5 seconds as a song starts. It does not follow the beat: the page cannot hear
  YouTube's sound.
- **Cheap.** A few copies of one small pre-drawn picture (`public/tv/flames.webp`, from `src/tv/flames.svg`)
  moved with transform and opacity only.
- **The video matters more.** 8 seconds into a song, then every minute, it times 90 frames. If over 10% are
  missed twice running it becomes a still, dim glow until the page is reloaded.
- **Reduced motion** shows only the still glow. Nothing in it is bright and still, for burn-in.

Measured in headless Chromium 1920x1080 with no graphics chip (all drawn by the processor) beside a 30 fps
video, which is harsher than a TV's own compositor but not a real TV:

| Processor allowed   | Page fps, no fire / fire | Video fps shown, no fire / fire | After the check      |
| ------------------- | ------------------------ | ------------------------------- | -------------------- |
| all of it           | 60 / 60                  | 30 / 30                         | keeps burning        |
| page slowed 6 times | 60 / 60                  | 30 / 30                         | not run              |
| 60% of one core     | 60 / 60                  | 30 / 30                         | keeps burning        |
| 40% of one core     | 60 / 44                  | 30 / 25                         | still glow, 30 again |
| 30% of one core     | 60 / 28                  | 30 / 19                         | still glow, 30 again |

The fire uses about a quarter of a core there; the still glow uses nothing measurable. To repeat it, cap the
whole browser: slowing only the page's thread (DevTools) does not slow the drawing.

## Safety

- One player at a time: linking a TV moves the music there; the old player (phone, laptop or another
  TV) stops at its next poll, and a TV the music has left can no longer report songs as ended.
- Linking needs the host's seat. A guest who scans the TV is told only the host can, and the server
  refuses it anyway (403) without using up the code.
- The TV code lives 10 minutes, works once, and wrong typed codes are limited in the database: by party, by
  address and for everyone together (`LINK_LIMITS` in `src/server/limits.ts`). The last two are shared with
  strangers, so they do not refuse a host by themselves: each party has a few tries of its own, up to a daily
  number for all parties started from one address, and up to a ceiling for everyone. Tries count only once
  the host's seat is checked, so a guest cannot use them up, and a right code costs nothing. The code is used
  up only once the party has moved (if two phones use it at the same moment, the loser's party moves back).
- The TV's QR code also carries a key, signed by the server for that screen and never shown as text. A host who
  scans it is past all those limits, so scanning works when typing is refused, and the refusal says so.
  An empty or damaged key counts as none: the code is then treated as typed.
- The link page names the TV's code ("Only do this if the TV in front of you shows 482 193"). The TV's
  QR code adds `?via=tv` (and its key); without it the link may have come from anyone, so **Not now** is the main
  button.
  The phone asks "Play party KTBMRW on the TV?" first, and the TV then shows that party's code.
- The TV gets its own cookie (`bonfire_player_<code>`, signed for the player only): it can play, pause,
  report songs and let go, but it is no member and never holds the host's seat. That cookie counts as
  a seat for the wrong-code limit, so a guesser on the party's Wi-Fi cannot shut the TV out.

## When something goes wrong

- **A lost TV.** The TV's polls (every 2.5 seconds, written down at most every 10) are its heartbeat,
  kept in `bonfire.seats` beside the members'. After 30 seconds without one, the host's remote says
  "The TV isn't answering" with **Play on this phone instead**, and guests see a notice. Polls that
  find nothing new learn this from the `X-Bonfire-Screen-Lost` header on the 204.
- **A TV that cannot play.** After three songs in a row fail on any player (TV or host's browser), the
  player stops on the third, the party is paused with reason "failing", every song stays in the queue,
  and the host is told. Resume tries that song again.
- **Paused time.** A pause or resume saves where the song had got to, so paused time never counts as
  played when the music moves to another screen.
- **Leaving the page.** A phone that plays pauses the party as its page goes (reason "away"). Coming
  back undoes only that pause, never one the host chose meanwhile, and linking a TV meanwhile carries
  on playing.

## Not tried on a real TV

Everything above was checked in desktop Chromium at 1920x1080 and 1280x720 with YouTube faked. Not yet:

- any real Samsung, LG or Fire TV browser, or a real remote (key codes other than Enter and arrows);
- whether YouTube's embedded player itself plays in those browsers (YouTube may need a newer engine
  than ours does), and how their autoplay rules behave;
- whether a TV dims or sleeps during a long party (the page asks for a wake lock where it can);
- what viewport each TV browser reports;
- how smoothly the fire runs beside YouTube's player on a TV's own chip.

The quickest check: open `/tv` on the TV, scan with a phone, and play one song to its end.
