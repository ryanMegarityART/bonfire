# Bonfire — project notes for agents

- One host screen plays the music; guests add songs and vote from their phones by QR or code, no accounts.
- Follow ~/Work/factory/standards/engineering.md. This repo is public: no secrets or personal details.
- YouTube's terms: play only through the official IFrame player on the host page. Never hide, cover or shrink
  it below 200x200, never touch adverts, no unofficial APIs, no scraping. Fetch only YouTube's oEmbed (and the
  Data API when `YOUTUBE_API_KEY` is set), never a URL a guest typed.
- `src/core` stays free of React and Next: bmXr will reuse it. A new music service is a `MusicProvider`
  registered in `src/server/runtime.ts`, plus a `Player` for the host page.
- Moving on is idempotent: `advance` names the song it is about, so two tabs or a retry never skip two.
- Follow DESIGN.md for screens. On the host's phone, sheets and dialogs open inside `OverlayRegion`, so they never
  cover the player; phone screens fit 390x664 without page scroll (`e2e/phone.e2e.ts`).
- `/tv` is plain HTML and a script compiled for old TV browsers (`src/tv`, docs/tv.md), not React: keep it so,
  and run `npm run build:tv` after changing what it imports. A TV holds a player-only seat, never the host's.
- Not now: Spotify, Apple Music, accounts.

@AGENTS.md
