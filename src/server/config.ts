/** Environment variables, as a plain record so tests can pass partial ones. */
export type EnvVars = Record<string, string | undefined>;

/** App connection string: DATABASE_URL (the shared project's transaction pooler in production). */
export function databaseUrl(env: EnvVars = process.env): string | undefined {
  return env.DATABASE_URL || env.POSTGRES_URL || undefined;
}

/**
 * True only outside Vercel, and only when development is set explicitly: BONFIRE_DEV=1, or
 * NODE_ENV=development (which `next dev` sets). The only place the in-memory store, the dev secret, fake YouTube and unlimited
 * address-less requests are allowed. Fails closed: an unset or unknown NODE_ENV is not local development.
 */
export function isLocalDev(env: EnvVars = process.env): boolean {
  return (
    !env.VERCEL && (env.BONFIRE_DEV === "1" || env.NODE_ENV === "development")
  );
}

/**
 * Where rooms are kept: Postgres when DATABASE_URL is set, memory for local development without a
 * database, and nowhere (rooms unavailable) in production without one.
 */
export function storeKind(
  env: EnvVars = process.env,
): "postgres" | "memory" | "none" {
  if (databaseUrl(env)) return "postgres";
  return isLocalDev(env) ? "memory" : "none";
}

/** The YouTube Data API key that switches search on; undefined leaves search hidden. Server only. */
export function youtubeApiKey(env: EnvVars = process.env): string | undefined {
  return env.YOUTUBE_API_KEY?.trim() || undefined;
}

/** True when YouTube lookups should be answered by a local fake (end-to-end tests; never in production). */
export function fakeYouTube(env: EnvVars = process.env): boolean {
  return env.BONFIRE_FAKE_YOUTUBE === "1" && isLocalDev(env);
}
