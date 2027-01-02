import { z } from "zod";
import type { TvCode } from "@/lib/screen-code";
import { ApiError } from "./errors";
import { SCREEN_KEY_PATTERN } from "./seat-token";
import type { ClientCommand, PlayerCommand } from "./service";

const itemId = z.string().min(1).max(64);

const pause = z.object({
  type: z.literal("pause"),
  paused: z.boolean(),
  reason: z.enum(["away", "failing"]).optional(),
});

const commandSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("vote"),
    itemId,
    vote: z.union([z.literal(1), z.literal(-1), z.literal(0)]),
  }),
  z.object({ type: z.literal("start") }),
  pause,
  z.object({
    type: z.literal("advance"),
    itemId,
    reason: z.enum(["ended", "skipped", "unplayable"]),
  }),
  z.object({ type: z.literal("remove"), itemId }),
  z.object({
    type: z.literal("remove-guest"),
    memberId: z.string().min(1).max(64),
  }),
  z.object({ type: z.literal("remove-guests-without-songs") }),
  z.object({ type: z.literal("end") }),
  z.object({ type: z.literal("play-here") }),
  z.object({
    type: z.literal("volume"),
    level: z.number().int().min(0).max(100),
  }),
]);

const playerSchema = z.discriminatedUnion("type", [
  pause,
  z.object({ type: z.literal("release") }),
  z.object({
    type: z.literal("advance"),
    itemId,
    reason: z.enum(["ended", "skipped", "unplayable"]),
  }),
  z.object({
    type: z.literal("position"),
    itemId,
    // Songs are rarely longer than a day; anything more is not a real position.
    seconds: z.number().min(0).max(86_400),
    duration: z.number().min(0).max(86_400).optional(),
  }),
]);

/** Checks untrusted JSON against `schema`; throws a 400 ApiError naming the problem. */
function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (result.success) return result.data;
  const problems = result.error.issues.map(
    (issue) => `${issue.path.join(".") || "body"}: ${issue.message}`,
  );
  throw new ApiError(
    400,
    "bad-request",
    `Invalid request: ${problems.join("; ")}`,
  );
}

/** A command from untrusted JSON. */
export const parseCommand = (body: unknown): ClientCommand =>
  parse(commandSchema, body);

/** The pasted text of an add request. */
export const parseAdd = (body: unknown): string =>
  parse(z.object({ link: z.string().min(1).max(2000) }), body).link;

/** The optional display name of a join request; "" when none was given. */
export const parseJoin = (body: unknown): string =>
  parse(z.object({ name: z.string().max(200).default("") }), body).name;

/** What a player reports, from untrusted JSON. */
export const parsePlayer = (body: unknown): PlayerCommand =>
  parse(playerSchema, body);

/**
 * The code a screen shows, as typed on the host's phone: six digits, spaces and dashes allowed. With the
 * `key` from the screen's QR code when the phone scanned it; whether it is the right one is not checked here.
 * An empty or damaged key proves nothing, so it counts as none: the code is then as good as typed.
 */
export const parseScreenCode = (body: unknown): TvCode => {
  const { code: raw, key } = parse(
    z.object({
      code: z.string().max(20),
      key: z.string().regex(SCREEN_KEY_PATTERN).optional().catch(undefined),
    }),
    body,
  );
  const code = raw.replace(/[\s-]/g, "");
  if (!/^\d{6}$/.test(code))
    throw new ApiError(
      400,
      "bad-screen-code",
      "TV codes are 6 digits, shown on the TV.",
    );
  return { code, key };
};
