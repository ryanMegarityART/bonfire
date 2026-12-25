import { createCleanupHandler } from "@/server/cleanup";
import { storeKind } from "@/server/config";
import { getStore } from "@/server/runtime";

const cleanup = createCleanupHandler({
  secret: () => process.env.CRON_SECRET,
  store: getStore,
});

/** GET /api/cron/cleanup: daily Vercel cron (vercel.json) deleting expired parties. Needs CRON_SECRET. */
export const GET = (request: Request) =>
  storeKind() === "none"
    ? Response.json({ deleted: 0, skipped: "no database configured" })
    : cleanup(request);
