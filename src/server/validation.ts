import { z } from "zod";
import { ApiError } from "./errors";
import type { ClientCommand } from "./service";

const itemId = z.string().min(1).max(64);

const commandSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("vote"),
    itemId,
    vote: z.union([z.literal(1), z.literal(-1), z.literal(0)]),
  }),
  z.object({ type: z.literal("start") }),
  z.object({ type: z.literal("pause"), paused: z.boolean() }),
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
  z.object({ type: z.literal("end") }),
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
