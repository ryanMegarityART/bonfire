import { randomBytes } from "node:crypto";
import { ProviderRegistry, type Rng } from "@/core";
import {
  databaseUrl,
  fakeYouTube,
  isLocalDev,
  storeKind,
  youtubeApiKey,
} from "./config";
import { createDatabase, type Database } from "./db/client";
import { DrizzleStore } from "./drizzle-store";
import { DrizzleUsageStore } from "./drizzle-usage-store";
import { createHttpApi, type HttpApi } from "./http";
import { sessionSecret } from "./seat-token";
import { createRoomService } from "./service";
import { createSongSearch } from "./song-search";
import { MemoryStore, type PartyStore } from "./store";
import { MemoryUsageStore, type UsageStore } from "./usage-store";
import { fakeYouTubeFetch } from "./youtube/fake";
import { createYouTubeProvider } from "./youtube/provider";
import { createYouTubeSearch } from "./youtube/search";

/** Cryptographically strong randomness for room codes. */
const cryptoRng: Rng = {
  next: () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32,
};

// One of each per server instance, built on first use so importing a route needs no env vars.
let database: Database | undefined;
let store: PartyStore | undefined;
let usage: UsageStore | undefined;
let api: HttpApi | undefined;
// Dev without a database keeps rooms in memory; on globalThis so hot reloads do not lose them.
const devGlobal = globalThis as {
  bonfireMemoryStore?: MemoryStore;
  bonfireMemoryUsage?: MemoryUsageStore;
};

/** The shared connection, or null for memory; throws if production has no database (routes check first). */
function getDatabase(): Database | null {
  const kind = storeKind();
  if (kind === "none")
    throw new Error(
      'DATABASE_URL is not set; run "factory db url" in the worktree for the local value, or set it in the Vercel project env vars',
    );
  if (kind === "memory") return null;
  return (database ??= createDatabase(databaseUrl()!));
}

/** The party store for this environment. */
export function getStore(): PartyStore {
  if (store) return store;
  const db = getDatabase();
  store = db
    ? new DrizzleStore(db)
    : (devGlobal.bonfireMemoryStore ??= new MemoryStore());
  return store;
}

/** The usage counters and search cache for this environment. */
export function getUsage(): UsageStore {
  if (usage) return usage;
  const db = getDatabase();
  usage = db
    ? new DrizzleUsageStore(db)
    : (devGlobal.bonfireMemoryUsage ??= new MemoryUsageStore());
  return usage;
}

/** The production wiring of the party API. Another music service is one more `register` here. */
export function getHttpApi(): HttpApi {
  if (api) return api;
  const key = youtubeApiKey();
  const providers = new ProviderRegistry().register(
    createYouTubeProvider(fakeYouTube() ? fakeYouTubeFetch : fetch),
  );
  api = createHttpApi(
    createRoomService({
      store: getStore(),
      providers,
      search: key
        ? createSongSearch({
            provider: createYouTubeSearch(key, fetch),
            usage: getUsage(),
            now: Date.now,
          })
        : null,
      rng: cryptoRng,
      now: Date.now,
      newId: () => randomBytes(12).toString("base64url"),
    }),
    {
      secret: sessionSecret(),
      usage: getUsage(),
      secureCookies: process.env.NODE_ENV === "production",
      addresslessUnlimited: isLocalDev(),
    },
  );
  return api;
}

/** 503 for every party route when production has no database configured. */
export function roomsUnavailable(): Response | null {
  if (storeKind() !== "none") return null;
  return Response.json(
    {
      error: {
        code: "offline",
        message:
          "Parties are not available yet: the server has no database configured (set DATABASE_URL).",
      },
    },
    { status: 503, headers: { "Cache-Control": "no-store" } },
  );
}
