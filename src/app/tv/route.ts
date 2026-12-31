import { tvPage } from "@/tv/page";

/**
 * GET /tv: the page a TV opens. Served as plain HTML from here, not as a React page, because TV browsers
 * are too old for the rest of the app (see src/tv/page.ts).
 */
export const GET = () =>
  new Response(tvPage(), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
