# Bonfire

<img src="public/bonfire_logo.png" alt="Bonfire logo" width="200">

Party rooms: one screen plays the music, and everyone adds songs and votes from their own phone. No
accounts and no app.

1. On the laptop or TV with the speakers, open Bonfire and press **Start a party**.
2. Guests scan the QR code (or type the 6-letter code) and paste YouTube links.
3. Press **Start the music**. Votes decide what plays next: highest score first, then oldest.

Started on a phone? Play it on a TV: open `/tv` on the TV (or **On a TV? Open the TV screen** on the home
page), then scan its code with the host's phone, or type it under **Play on a TV or laptop**. The TV plays
from where the phone was, shows the code for guests, and the phone becomes the remote (pause, skip, volume,
end, and **Play on this phone instead**). On a phone, the music plays only while its page is open: leaving
pauses the party, and coming back carries on.

Good to know for the host: keep the party page open and in front. Songs play in YouTube's own visible
player, adverts as YouTube shows them. YouTube says adverts in embedded videos come from being signed out or
from blocked YouTube cookies ([YouTube Help](https://support.google.com/youtube/answer/7437519)), so a host
signed in to YouTube Premium in the same browser, with cookies allowed, may get none (being tested). After a reload the
song carries on where it was, though some browsers want one tap on **Turn the sound on**. Only the browser
that started the party can control it, so do not clear its cookies. If it has the party open in two tabs, one
plays the music and the other offers **Play it here**. Below the player, the host can remove a guest and end
the party.

## How it fits together

- [`src/core`](src/core/README.md): the party rules, framework-free (bmXr will reuse it)
- [`src/player`](src/player/README.md): keeps the YouTube player in step with the party
- `src/server`: the party API: stores (Postgres, or memory in development), signed HttpOnly seat cookies,
  rate limits, YouTube lookups and search, daily cleanup. Each change saves the whole party with a version number;
  browsers poll every 2.5 seconds and get an empty 204 when nothing is new
- `src/components`: the host screen, the guest's phone and the home page; `/qa/<screen>` shows them with
  made-up parties (not served in production)
- [`src/tv`](docs/tv.md): `/tv`, the TV page: plain HTML and a script compiled for old TV browsers, not
  React. One player at a time: the host links a TV with its 6-digit code (10 minutes, once only, host's
  seat needed); the TV gets a player-only seat in its own cookie, never the host's

Limits: 5 waiting songs per guest (none for the host), 100 songs and 100 people per party, 1000 parties at
once, 30 of them started from one address. A party untouched for 48 hours has expired. When all places are taken, a new party takes the
place of one not in use: first those with no guests and no songs that nobody has changed or had open for 30
minutes, then others that nobody has for 6 hours, the fullest last. If there are none, the new party is refused;
one in use is never ended to make room. In a full party, a guest with
no songs gives up their seat after 5 minutes away, or 30 if they have voted. A guest the host removed can join
again from the same browser after 10 minutes; one removed with everyone who has no songs can come straight back.

Counted in the database, for all servers together (`src/server/limits.ts`): new parties, new guests, wrong TV
codes, wrong party codes and new TV codes, and searches per UTC day (90 in all, 15 per address, 10 per party;
results are shared for a day and cost nothing again). Addresses are stored only as keyed hashes, and the daily
cleanup deletes expired ones. The other per-address and per-guest rate limits are counted in each server's
memory, so on Vercel they damp bursts rather than enforce a total.

```sh
npm ci
npm run dev           # parties in memory when DATABASE_URL is not set
factory preview up    # on this worktree's branch database
npm run check         # lint, format, types, unit tests
npm run test:e2e      # a host, two guests and a TV in real browsers, with YouTube faked
npm run build:tv      # after changing anything the TV page's script imports (a test checks it)
npm run video         # the how-to video, from the real app (needs ffmpeg; docs/video.md)
```

## Environment

| Variable                 | Where      | Purpose                                                                       |
| ------------------------ | ---------- | ----------------------------------------------------------------------------- |
| `DATABASE_URL`           | Production | Transaction pooler (port 6543), set by `factory db provision`                 |
| `DIRECT_URL`             | Production | Session pooler (port 5432) for migrations, set by `factory db provision`      |
| `BONFIRE_SESSION_SECRET` | Production | Signs the seat cookies, the host's included: a long random string             |
| `CRON_SECRET`            | Production | Lets Vercel's daily cron delete expired parties: another random string        |
| `YOUTUBE_API_KEY`        | Optional   | Turns on search (YouTube Data API v3). Without it the search box is hidden    |
| `GITHUB_TOKEN`           | Preview    | Lets the Vercel ignore step read PR labels                                    |
| `BONFIRE_FAKE_YOUTUBE`   | Tests only | `1` fakes YouTube lookups; ignored outside local development                  |
| `BONFIRE_DEV`            | Never set  | `1` forces development mode; ignored on Vercel, never set it on a real server |

## Going live

From the main checkout:

```sh
# 1. The Vercel project. Set nothing else by hand: vercel.json has the framework, region and cron.
vercel project add bonfire
vercel link --yes --project bonfire
vercel git connect

# 2. The database role and schemas (bonfire, bonfire_meta) on the shared project, and both database URLs.
factory db provision bonfire --vercel-project bonfire

# 3. The two secrets, generated and sent without being shown.
openssl rand -base64 48 | tr -d '\n' | vercel env add BONFIRE_SESSION_SECRET production
openssl rand -base64 48 | tr -d '\n' | vercel env add CRON_SECRET production

# 4. Deploy. The build runs the migrations first; if they fail, nothing goes live.
vercel --prod
```

Then check: start a party, join from a phone on mobile data, add a song, let it play to its end.

Search, later: create a YouTube Data API v3 key in Google Cloud, restrict it to that API, add it with
`vercel env add YOUTUBE_API_KEY production` and redeploy. The free quota is about 100 searches a day.
