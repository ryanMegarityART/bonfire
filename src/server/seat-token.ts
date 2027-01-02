import { createHmac, timingSafeEqual } from "node:crypto";
import { isLocalDev, type EnvVars } from "./config";

/** Name of the httpOnly cookie that carries the seat token for one room. */
export function seatCookieName(code: string): string {
  return `bonfire_seat_${code}`;
}

/**
 * Name of the httpOnly cookie that carries a linked screen's player seat for one room. Apart from the seat
 * cookie, so a host who links their own browser keeps the host's seat.
 */
export function playerCookieName(code: string): string {
  return `bonfire_player_${code}`;
}

/** Name of the httpOnly cookie of a screen waiting to be linked. */
export const SCREEN_COOKIE = "bonfire_screen";

/** What player tokens sign in place of the room code, so a seat token is never a player token. */
export const playerTokenScope = (code: string) => `player-${code}`;

/** What a waiting screen's token signs in place of a room code. */
export const SCREEN_TOKEN_SCOPE = "screen";

/** How long a seat token (and its cookie) stays valid. */
export const SEAT_TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7;

/**
 * Reads the signing secret from BONFIRE_SESSION_SECRET. Fails closed: without
 * it, a fixed dev secret is used only in explicit local development (`isLocalDev`:
 * BONFIRE_DEV=1 or NODE_ENV=development, never on Vercel); anywhere else this
 * throws so forged tokens are impossible.
 */
export function sessionSecret(env: EnvVars = process.env): string {
  const secret = env.BONFIRE_SESSION_SECRET;
  if (secret) return secret;
  if (isLocalDev(env)) return "bonfire-dev-secret-not-for-production";
  throw new Error(
    "BONFIRE_SESSION_SECRET is not set; set it to a long random string in the environment variables (or BONFIRE_DEV=1 for local development only)",
  );
}

function sign(secret: string, payload: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

/**
 * Makes a tamper-proof token binding a seat to a room until `expiresAtMs`:
 * `<code>.<seatId>.<expiresAtMs>.<signature>`. Seat ids must not contain dots (UUIDs do not).
 */
export function signSeatToken(
  secret: string,
  code: string,
  seatId: string,
  expiresAtMs: number,
): string {
  const payload = `${code}.${seatId}.${expiresAtMs}`;
  return `${payload}.${sign(secret, payload)}`;
}

/** Returns the seat id if `token` is validly signed for room `code` and not expired at `nowMs`, else null. */
export function verifySeatToken(
  secret: string,
  code: string,
  token: string | undefined,
  nowMs: number,
): string | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 4 || parts[0] !== code) return null;
  const [, seatId, expires, signature] = parts;
  const expected = Buffer.from(sign(secret, `${code}.${seatId}.${expires}`));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given))
    return null;
  // The expiry is inside the signed payload, so it cannot be extended by editing the cookie.
  if (!(Number(expires) > nowMs)) return null;
  return seatId;
}

/**
 * What a waiting screen's QR code carries besides its six-digit code: 96 bits only this server can work out
 * from the screen's seat id, so a phone that has it has seen the screen.
 */
export function screenKey(secret: string, screenId: string): string {
  return sign(secret, `screen-key:${screenId}`).slice(0, 16);
}

/** What every `screenKey` looks like; anything else was cut off or damaged on the way. */
export const SCREEN_KEY_PATTERN = /^[\w-]{16}$/;

/** Whether `key` is this screen's `screenKey`. */
export function isScreenKey(
  secret: string,
  screenId: string,
  key: string,
): boolean {
  const expected = Buffer.from(screenKey(secret, screenId));
  const given = Buffer.from(key);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** Finds one cookie value in a Cookie header; null if absent. */
export function readCookie(
  header: string | null,
  name: string,
): string | undefined {
  for (const part of (header ?? "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return undefined;
}

/** Builds the Set-Cookie value that stores a seat token (7 days, httpOnly, same-site). */
export function seatCookie(
  code: string,
  token: string,
  secure: boolean,
  name = seatCookieName(code),
  maxAgeSeconds = SEAT_TOKEN_TTL_SECONDS,
): string {
  return [
    `${name}=${token}`,
    "Path=/",
    `Max-Age=${maxAgeSeconds}`,
    "HttpOnly",
    "SameSite=Lax",
    ...(secure ? ["Secure"] : []),
  ].join("; ");
}
