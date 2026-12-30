import { createCleanupHandler } from "@/server/cleanup";
import { storeKind } from "@/server/config";
import { getStore, getUsage } from "@/server/runtime";

const cleanup = createCleanupHandler({
  secret: () => process.env.CRON_SECRET,
  store: getStore,
  usage: getUsage,
});

/** GET /api/cron/cleanup: daily Vercel cron (vercel.json) deleting expired parties, counters and searches. Needs CRON_SECRET. */
export const GET = (request: Request) =>
  storeKind() === "none"
    ? Response.json({ deleted: 0, skipped: "no database configured" })
    : cleanup(request);
