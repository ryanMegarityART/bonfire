import type { TvFixture } from "./client";
import { tvPage } from "./page";

/** The TV page with a made-up state, for QA screenshots; 404 in production, like /qa/<screen>. */
export function qaTvPage(fixture: TvFixture): Response {
  if (process.env.VERCEL_ENV === "production")
    return new Response("Not found", { status: 404 });
  return new Response(tvPage(fixture), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
