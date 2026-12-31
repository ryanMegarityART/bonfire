"use client";

import { TriangleAlertIcon, TvIcon, WifiOffIcon } from "lucide-react";
import { useEffect, useState } from "react";
import type { Notice } from "@/core";

const SHOWN_FOR_MS = 15_000;

/**
 * News everyone should see: the connection is down, the TV has gone quiet, or a song had to be passed
 * over. A notice shows for 15 seconds from when this page first gets it; one that was already there on
 * arrival is old news.
 */
export function Notices({
  notice,
  offline,
  screenLost = false,
}: {
  notice: Notice | null;
  offline: boolean;
  /** The party's TV has gone quiet. */
  screenLost?: boolean;
}) {
  const [seenId, setSeenId] = useState(notice?.itemId);
  const fresh = notice && notice.itemId !== seenId ? notice : null;
  const freshId = fresh?.itemId;

  useEffect(() => {
    if (!freshId) return;
    const timer = setTimeout(() => setSeenId(freshId), SHOWN_FOR_MS);
    return () => clearTimeout(timer);
  }, [freshId]);

  return (
    <div role="status" className="grid grid-cols-1 gap-2 empty:hidden">
      {offline ? (
        <p className="flex items-center gap-3 rounded-lg border border-border bg-surface-raised px-4 py-3">
          <WifiOffIcon className="size-5 shrink-0" aria-hidden />
          Connection lost. Trying again…
        </p>
      ) : null}
      {screenLost && !offline ? (
        <p className="flex items-center gap-3 rounded-lg border border-border bg-surface-raised px-4 py-3">
          <TvIcon className="size-5 shrink-0" aria-hidden />
          The TV isn&rsquo;t answering. The host can play the music on their
          phone instead.
        </p>
      ) : null}
      {fresh ? (
        <p className="flex items-center gap-3 rounded-lg border border-border bg-surface-raised px-4 py-3">
          <TriangleAlertIcon className="size-5 shrink-0" aria-hidden />
          <span className="min-w-0 break-words">
            “{fresh.title}” can&rsquo;t be played here, so we moved on.
          </span>
        </p>
      ) : null}
    </div>
  );
}
