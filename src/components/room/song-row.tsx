import type { ReactNode } from "react";
import type { QueueItemView } from "@/core";
import { Artwork } from "./artwork";

/** One waiting song: cover, title, artist and who added it, with `children` as its controls. */
export function SongRow({
  item,
  children,
}: {
  item: Pick<QueueItemView, "track" | "addedBy" | "yours">;
  children?: ReactNode;
}) {
  return (
    <li className="flex items-center gap-3 border-b border-border py-3 last:border-b-0">
      <Artwork track={item.track} className="w-16 sm:w-20" />
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 leading-snug font-semibold break-words">
          {item.track.title}
        </p>
        <p className="line-clamp-2 text-sm break-words text-muted-foreground">
          {item.track.artist ? `${item.track.artist}, ` : ""}
          added by {item.yours ? "you" : item.addedBy}
        </p>
      </div>
      {children}
    </li>
  );
}
