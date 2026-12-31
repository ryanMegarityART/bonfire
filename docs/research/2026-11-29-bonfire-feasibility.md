# Bonfire feasibility research (2026-11-29)

Issue: #2. Research only; no accounts were created and no code was written.
Sourcing note: figures come from vendor docs and search summaries gathered on
2026-11-29. Items marked **(verify)** were not confirmed against a primary source
and must be checked before committing to them. Terms of Service (ToS) readings are
not legal advice.

## Summary

- **No competitor combines** multi-service support, guests with no account, voting and a
  TV mode. Spotify Jam and Apple SharePlay are single-service and tied to their own apps.
- **YouTube Music has no official API.** The only ToS-clean playback route is the
  YouTube IFrame Player on the host's device, but it must stay visible/foreground and
  plays the *YouTube* catalogue (videos, including official audio/"topic" tracks), not
  the YT Music app. Embedded-player ads come from being signed out or from blocked
  YouTube cookies ([YouTube Help](https://support.google.com/youtube/answer/7437519)), so a host signed in to Premium in the
  same browser, with cookies allowed, may get none (the owner is testing this).
- **Recommended MVP:** a *host player page* (browser tab or TV) that embeds the YouTube
  IFrame Player and is driven by our queue. Search via a thin `SearchProvider`. This
  avoids storing any YouTube credential for playback and avoids unofficial APIs.
- **Biggest risks:** (1) embedded playback never plays in the background, and the
  host's Premium may only remove ads when they are signed in to YouTube in that browser
  (being tested), which undercuts the "only the host needs premium" pitch for
  YouTube; (2) the YouTube Data API search quota is tiny by default; (3) Spotify's
  2026 developer-mode limits make Spotify hard for a hobby project.
- **Owner decisions needed** are listed in [section 7](#7-owner-decisions).

## 1. Prior art and competitors

| Product | What it does | Gap for Bonfire |
| --- | --- | --- |
| [Spotify Jam](https://support.spotify.com/us/article/jam/) | Premium host starts a session; invite by QR/link/proximity; up to 32 people ([TechCrunch](https://techcrunch.com/2023/09/26/spotify-launches-jam-a-real-time-collaborative-playlist-controlled-by-up-to-32-people)). Free users can join in person, remote joining needs Premium. Host can restrict guests to adding songs. | Spotify only. Guests still need the Spotify app and an account. No voting, no TV mode. |
| [Apple Music SharePlay](https://support.apple.com/en-al/108767) | Host with subscription; on web/Apple TV guests need only an Apple Account, not a subscription ([web](https://support.apple.com/guide/music-web/apdm73c915ed/web)). Host approves guests. | Apple Account still required; iPhone-centric (Android join unconfirmed). Apple only. No voting. |
| YouTube Music | No live shared queue found. Collaborative playlists via link/QR, later with thumbs up/down that reorder ([Android Central](https://www.androidcentral.com/apps-software/youtube/youtube-is-making-playlist-listening-a-bit-more-democratic), [MBW](https://musicbusinessworldwide.com/youtube-unveils-a-wave-of-new-features-including-collaborative-playlists-fan-badges-and-a-sleep-timer)). Third-party extensions (e.g. [YTM Jam](https://chromewebstore.google.com/detail/ytm-jam/phaoddofgopdggbfjhoaogagjpjbckfm)) exist. | Playlist editing, not a live party queue; guests need Google accounts. Closest official feature to watch. |
| JQBX, Festify, OutLoud, Jukestar, Soundtrack Your Brand | Spotify-based social listening rooms / jukeboxes (Soundtrack Your Brand is commercial background music). | Mostly Spotify-only and fragile: Spotify's SDK and API shutdowns hurt Jukestar/OutLoud-style apps ([community thread](https://community.spotify.com/t5/Spotify-for-Developers/Please-reconsider-shutting-down-iOS-Android-streaming-SDKs/td-p/5426757), [Headphonesty](https://www.headphonesty.com/2026/02/spotify-crackdown-thousands-third-party-music-apps/)). Current status of each **(verify)**; I could not confirm which are still live. |

**Bonfire's gap:** provider-neutral rooms, guests join with zero account via QR, voting
as a first-class feature, and a branded big-screen mode. Lesson from the dead
competitors: they depended on one vendor's goodwill, so the adapter design (section 3)
and a ToS-clean YouTube path matter more than features.

## 2. YouTube Music feasibility

| Option | Search / queue / control | ToS risk | Reliability | Ads / Premium | Host device |
| --- | --- | --- | --- | --- | --- |
| **A. IFrame Player API on host page** ([policies](https://developers.google.com/youtube/terms/required-minimum-functionality)) | Play any video id we choose, queue is ours. | Low if compliant: must show the player, no background play (e.g. minimized window), do not block/replace ads, 200x200 minimum viewport, autoplay rules, Referer identification. | Good; official and stable. Mobile browsers pause in background, so a laptop/TV browser is better. | Ads play through the embed for signed-out viewers; a host signed in to Premium in the same browser, with YouTube cookies allowed, may get none ([YouTube Help](https://support.google.com/youtube/answer/7437519); being tested). | Any device with a browser kept in the foreground; TV-browser/Chromecast-with-browser ideal. |
| **B. YouTube Data API v3 for search** ([quota](https://developers.google.com/youtube/v3/determine_quota_cost)) | `search.list` costs 100 units; default 10,000 units/day for the project, so roughly 100 searches/day. More quota needs a compliance audit ([audits](https://developers.google.com/youtube/v3/guides/quota_and_compliance_audits)). | Low. | Official, but quota is the bottleneck. Can filter to the Music category (`videoCategoryId=10`) but results are videos, not an album/track catalogue. | n/a | Server-side only. |
| **C. Unofficial client ([ytmusicapi](https://ytmusicapi.readthedocs.io/))** | Rich music-aware search, library, playlists, queue-like control via host cookies. | **High.** Emulates the web client with the user's cookies; not covered by the API terms; can breach YouTube ToS. YouTube has acted against wrappers ([Musi](https://www.digitalmusicnews.com/2024/08/11/is-youtube-cracking-down-on-api-wrapper-apps-like-musi/)). | Fragile: breaks when YouTube changes internals; cookie auth can expire. Storing a host's Google cookies is also a security liability. | Does not itself play audio; playback still needs a player. | Server, plus host cookies. |
| **D. Host browser extension / companion driving music.youtube.com** | Real YT Music playback with the host's Premium (no ads, background ok). | Medium-high: automating the site's UI is outside the intended use; extension store review risk. | Fragile (DOM changes), desktop only. | Premium applies. | Desktop Chrome/Firefox with the extension. Existing example: [YTM Jam](https://chromewebstore.google.com/detail/ytm-jam/phaoddofgopdggbfjhoaogagjpjbckfm). |
| **E. Casting** | No documented public API to cast arbitrary YT Music queues from a backend; the Cast protocol for YouTube is controlled by YouTube's own receiver. | Unclear **(verify)**. | Not viable server-side. | n/a | Not recommended. |

### Recommendation

1. **MVP = A + B, behind our adapter interface.** The host opens `/host/<room>` on a
   laptop/TV browser; that page runs the IFrame player and reports progress to the API.
   Guests search (server calls the Data API with a server-side API key; **cache
   aggressively** and rate-limit, see section 4) and queue video ids.
2. **Search quota workaround within ToS:** cache results by normalised query, prefer
   `videos.list` (1 unit) for lookups by id, request a quota extension via the audit once
   there is a real app, and let hosts bring their own API key as an escape hatch.
3. **Optional later, opt-in, clearly labelled experimental:** option D as a "Premium
   mode" for hosts who accept the risk. Never default to C or D.
4. **State plainly:** with the embed, "only the host needs Premium" is only
   half true for YouTube: guests need nothing, but the host's Premium never enables
   background play, and may remove ads only when they are signed in to YouTube in the
   playing browser (being tested). This is the main product trade-off of staying within
   ToS. Spotify and Apple Music (below) deliver the pitch properly because their
   official SDKs play under the host's subscription.

## 3. Other services

| Service | Search | Queue / playback control | Auth model | Hurdles |
| --- | --- | --- | --- | --- |
| **Spotify** | Web API `search` | Player endpoints incl. add-to-queue, play, skip; **host Premium required**. Playback in a browser via Web Playback SDK. | OAuth (Authorization Code + PKCE), server holds refresh token. | Feb 2026: [dev-mode apps limited to 5 users, owner needs Premium](https://techcrunch.com/2026/02/06/spotify-changes-developer-mode-api-to-require-premium-accounts-limits-test-users/); some endpoints removed. Extended quota reportedly requires a registered business and ~250k MAU ([community thread](https://community.spotify.com/t5/Spotify-for-Developers/February-2026-Spotify-for-Developers-update-thread/td-p/7330564/page/2)); details **(verify)**. Fine for the owner's own use, not for a public launch. |
| **Apple Music** | Apple Music API catalogue search | MusicKit JS plays full tracks in the host's browser for a subscriber; queue managed by us. | Developer token (JWT signed with our key, needs [Apple Developer Program](https://developer.apple.com/documentation/applemusicapi/generating-developer-tokens.md) membership) plus a Music User Token from the host ([docs](https://developer.apple.com/tutorials/data/documentation/applemusicapi/user-authentication-for-musickit.md)). | Paid developer account; several forum reports of auth errors ([example](https://developer.apple.com/forums/thread/837028)). Without a subscriber token only previews play. |
| **Tidal** | [Open API v2](https://apis.io/providers/tidal/) (JSON:API) | Playback API exists but SDK/playback access terms unclear **(verify)**. | OAuth client credentials / PKCE. | Developer dashboard + terms; playback eligibility unconfirmed. Low priority. |
| **Deezer** | Public search API | Full playback needs a partner arrangement. | OAuth. | Reports that new app creation is closed ([community](https://en.deezercommunity.com/features-feedback-44/api-auth-impossible-80857)); partnership via [FAQ](https://support.deezer.com/hc/en-gb/articles/360011538897-Deezer-FAQs-For-Developers). Treat as unavailable. |
| **SoundCloud** | Public API | Stream public tracks; embeddable widget. | Client credentials for public data. | App registration reopened but needs an Artist Pro subscription ([docs](https://developers.soundcloud.com/docs/api/register-app)); catalogue is user uploads, not mainstream music. |

### Provider adapter interface (proposed)

```ts
/** A track as the rest of Bonfire sees it, independent of service. */
interface Track {
  provider: ProviderId;          // 'youtube' | 'spotify' | ...
  providerTrackId: string;
  title: string;
  artists: string[];
  artworkUrl?: string;
  durationMs?: number;
}

/** Server side: catalogue lookups. Never receives guest credentials. */
interface SearchProvider {
  readonly id: ProviderId;
  search(query: string, opts: { limit: number; signal?: AbortSignal }): Promise<Track[]>;
  getTrack(providerTrackId: string): Promise<Track | null>;
}

/** Runs in the host/TV browser; wraps the service's player SDK. */
interface PlaybackController {
  readonly id: ProviderId;
  load(track: Track): Promise<void>;
  play(): Promise<void>;
  pause(): Promise<void>;
  onEnded(handler: () => void): () => void;   // returns unsubscribe
  onError(handler: (err: Error) => void): () => void;
}

/** Host linking, only for providers that need it (Spotify, Apple). */
interface HostAuthProvider {
  readonly id: ProviderId;
  beginLink(roomId: string): Promise<{ redirectUrl: string }>;
  completeLink(params: URLSearchParams): Promise<void>; // stores encrypted tokens
  revoke(roomId: string): Promise<void>;
}
```

Providers register themselves in a registry (`registerProvider({search, playback, auth})`),
so adding Spotify is a new module, not an edit to the core. YouTube's `HostAuthProvider`
is empty because the IFrame needs no host token.

## 4. Architecture sketch

- **Stack:** Next.js + TypeScript, Postgres via Drizzle (schema `bonfire`), Neon +
  Vercel, per the factory standard.
- **Data model (core):** `room` (code, host secret hash, provider, settings),
  `guest` (anonymous id, optional display name, room), `queue_item` (track JSON,
  added_by, position, status), `vote` (item, guest, +1/-1, unique per pair).
- **Identity:** the host gets a long random host secret in an HttpOnly cookie when
  creating a room. Guests get a signed anonymous cookie on join; a display name is
  optional. Room codes are short (e.g. 6 chars, no ambiguous letters) plus a longer
  invite token in the QR link.
- **Playback location:** the host page (or a separate TV page, same code) is the only
  client that plays audio. It is the authority for "now playing" and calls
  `POST /api/rooms/:id/advance` on track end.
- **Realtime options** (queue, votes, now playing):
  | Option | Free-tier fit | Notes |
  | --- | --- | --- |
  | Server-Sent Events + polling fallback | Vercel functions have duration limits, so long-lived streams are awkward. | Simplest; fine for small rooms with short polling (2-3 s). |
  | Postgres `LISTEN/NOTIFY` | Needs a persistent process; poor fit for serverless. | Skip. |
  | Hosted pub/sub (Ably, Pusher, Supabase Realtime, PartyKit) | Each has a free tier with connection/message caps **(verify current limits)**. | Best UX; adds a vendor. Keep behind a `RealtimeChannel` interface. |
  Recommendation: start with 2-3 s polling of a versioned room snapshot (ETag), swap in a
  hosted pub/sub behind the same interface when needed.
- **Secrets:** YouTube needs only a server API key (env var, never sent to clients). For
  Spotify/Apple: tokens stored server-side only, encrypted at rest (AES-GCM with a key
  from env, per-row nonce), minimum scopes (`user-modify-playback-state`,
  `user-read-playback-state`), revocable from the host UI, deleted when the room closes
  or after a TTL. Guests never receive tokens; all provider calls go through our API.
- **Abuse protection for anonymous guests:** per-IP and per-guest rate limits on search
  and add (e.g. token bucket in Postgres or Upstash Redis free tier **(verify)**);
  per-guest queue cap and duplicate suppression; host controls (kick, mute guest, lock
  queue, blocklist); name profanity filter; CAPTCHA/Turnstile only on room creation if
  abused; search result caching to protect the YouTube quota; room auto-expiry.

## 5. Phased plan (ready-to-start briefs)

**Phase 1: MVP (YouTube)**
- Brief: Next.js app scaffold with factory standards (CI, lefthook, Vitest, Drizzle).
  Create room; host player page with IFrame player; guest join by code/link/QR; search
  via `SearchProvider(youtube)` with caching; add to queue; auto-advance.
- Done when: host and a guest on a different phone, with no accounts, can queue three
  tracks that play in order on the host page; API key never reaches the client; search
  rate-limited; unit tests for queue logic and rate limiter; `npm run check` green;
  README and a recorded ToS compliance checklist for the player (visible, no ad
  blocking).

**Phase 2: Names and voting**
- Brief: optional display name or anonymous; up/down votes (one per guest per item);
  ordering rule (score then age) and auto-drop at a host-set threshold; host moderation.
- Done when: pure scoring/ordering function fully unit-tested; two guests voting
  reorders the queue within a few seconds; a downvoted item drops off at threshold;
  names show on queue items.

**Phase 3: TV display mode**
- Brief: `/tv/<room>` big-screen page: now playing with artwork, upcoming queue, join
  QR, Bonfire branding. Needs `factory qa`.
- Done when: renders at 1080p/4K without scroll, updates live, QR scans from 3 m, QA
  passes.

**Phase 4: More services**
- Brief: implement Spotify (owner-only dev mode first), then Apple Music, behind the
  adapter registry; host auth + encrypted token storage + revoke.
- Done when: switching a room's provider needs no core edits; tokens verified
  encrypted and absent from any client response; contract tests shared across adapters.

**Phase 5 (optional): "Premium mode" for YouTube Music** via extension, only if the
owner accepts the ToS risk (see 7).

## 6. Reuse from the existing frontend

The repo has an Angular 19 app in `frontend/` (initial layout, `home` and `party-room`
components, logo assets in `frontend/public/`, SCSS styling, toggle styling). It has
no API integration and no tests beyond generated specs. The factory standard stack is
Next.js, so the Angular code will not run as-is.
- **Reusable:** logos/branding assets, visual design (layout, colours, copy), and the
  structure of the home and party-room screens as a reference for the new React
  components.
- **Needs a decision:** port to Next.js (recommended, matches Vercel/factory tooling,
  and shadcn/registry components) or keep Angular and build only the API in Next.js.
- The repo also lacks the factory CI/hooks scaffolding requested in issue #1
  (`factory project check bonfire`); that belongs in the Phase 1 scaffold.

## 7. Owner decisions

1. **Accept the YouTube embed trade-off?** Host Premium never allows background play in
   the ToS-clean path, and may remove ads only when the host is signed in to YouTube in
   that browser (being tested). Alternative: opt-in extension (D), which
   carries ToS risk. *My recommendation: ship A, label D experimental, never C.*
2. **Port the Angular frontend to Next.js, or keep it?** (Recommend port.)
3. **Google Cloud project + YouTube Data API key** (free; needs the owner's Google
   account) and later a quota-extension audit.
4. **Developer accounts for later phases:** Spotify (owner Premium, 5-user dev mode
   cap), Apple Developer Program (paid annual fee), none needed for Phase 1-3.
5. **Realtime vendor:** polling first; approval needed if a paid or third-party tier
   is wanted.
6. **Naming/branding checks** (trademark, "Bonfire" is a common name) before public
   launch.
