# The TV page (`/tv`)

A TV opens `/tv` and shows a QR code and a 6-digit code: nothing to type or press on the remote. The
host scans it with the phone that started the party (or types the code under **Play on a TV or
laptop**), confirms on the phone, and the TV plays the party's music from where it was. A phone with
no party that scans it starts one. The TV also shows the party's own code for guests and what is next.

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

## Safety

- One player at a time: linking a TV moves the music there; the old player (phone, laptop or another
  TV) stops at its next poll, and a TV the music has left can no longer report songs as ended.
- Linking needs the host's seat. A guest who scans the TV is told only the host can, and the server
  refuses it anyway (403) without using up the code.
- The TV code lives 10 minutes, works once, and tries are limited to 20 per 10 minutes per address.
  The phone asks "Play party KTBMRW on the TV?" first, and the TV then shows that party's code.
  Left as it is: someone trying codes from many addresses could, rarely, land their party on a stranger's
  TV that is waiting with a code (a hit is about one in a million per try for each waiting TV). It
  takes nothing from anyone's party, and that TV's owner sees a party code they do not know.
- The TV gets its own cookie (`bonfire_player_<code>`, signed for the player only): it can play, pause
  and report songs, but it is no member and never holds the host's seat.

## Not tried on a real TV

Everything above was checked in desktop Chromium at 1920x1080 and 1280x720 with YouTube faked. Not yet:

- any real Samsung, LG or Fire TV browser, or a real remote (key codes other than Enter and arrows);
- whether YouTube's embedded player itself plays in those browsers (YouTube may need a newer engine
  than ours does), and how their autoplay rules behave;
- whether a TV dims or sleeps during a long party (the page asks for a wake lock where it can);
- what viewport each TV browser reports.

The quickest check: open `/tv` on the TV, scan with a phone, and play one song to its end.
