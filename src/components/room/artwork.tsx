import { Music2Icon } from "lucide-react";
import type { Track } from "@/core";
import { cn } from "@/lib/utils";

/** A track's cover in its own 16:9 shape, or a note when it has none. Decorative: the title is beside it. */
export function Artwork({
  track,
  className,
}: {
  track: Track;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "grid aspect-video shrink-0 place-items-center overflow-hidden rounded-md bg-surface-raised text-muted-foreground",
        className,
      )}
    >
      {track.artworkUrl ? (
        // Already thumbnail-sized by YouTube; the image optimiser would only spend hosting quota.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={track.artworkUrl}
          alt=""
          loading="lazy"
          className="size-full object-cover"
        />
      ) : (
        <Music2Icon className="size-1/3" aria-hidden />
      )}
    </div>
  );
}
