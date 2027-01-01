"use client";

import {
  PauseIcon,
  PlayIcon,
  SkipForwardIcon,
  Volume1Icon,
  Volume2Icon,
} from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/text-field";
import type { PlaybackStatus } from "@/player/playback";
import type { ClientCommand, RoomView } from "@/server/service";

type Send = (command: ClientCommand) => Promise<string | null>;

/** The song playing, with Pause, Skip and, for a TV, the volume. */
export function NowPlaying({
  view,
  controls,
  compact,
  status,
  send,
  onTapToPlay,
}: {
  view: RoomView;
  /** False while another tab plays the music: nothing here acts on a player that is out of sight. */
  controls: boolean;
  /** For a phone: one row, with Pause and Skip as icons beside the title. */
  compact: boolean;
  status: PlaybackStatus;
  send: Send;
  onTapToPlay: () => void;
}) {
  const { current } = view;
  const { pending, error, run } = useCommand(send);
  return (
    <div className="grid shrink-0 grid-cols-1 gap-2 lg:gap-4">
      <div
        className={
          compact
            ? "flex items-center gap-2"
            : "flex flex-wrap items-center justify-between gap-4"
        }
      >
        <div className={compact ? "min-w-0 flex-1" : "min-w-0 flex-1 basis-72"}>
          <h1
            className={
              compact
                ? "line-clamp-2 text-lg leading-tight font-bold break-words"
                : "line-clamp-2 text-2xl leading-tight font-bold break-words 2xl:text-4xl"
            }
          >
            {current ? current.track.title : "The queue is empty"}
          </h1>
          <p
            className={
              compact
                ? "truncate text-sm text-muted-foreground"
                : "text-lg text-muted-foreground 2xl:text-2xl"
            }
          >
            {current
              ? `${current.track.artist ? `${current.track.artist}, ` : ""}added by ${current.yours ? "you" : current.addedBy}`
              : "The next song added plays straight away."}
          </p>
        </div>
        {current && controls ? (
          <div className="grid shrink-0 gap-2">
            <div className={compact ? "flex gap-2" : "flex gap-3"}>
              <Button
                size={compact ? "icon" : "lg"}
                pending={pending === "pause"}
                onClick={() =>
                  run("pause", { type: "pause", paused: !view.paused })
                }
              >
                {compact && pending === "pause" ? null : view.paused ? (
                  <PlayIcon aria-hidden />
                ) : (
                  <PauseIcon aria-hidden />
                )}
                <span className={compact ? "sr-only" : undefined}>
                  {view.paused ? "Resume" : "Pause"}
                </span>
              </Button>
              <Button
                size={compact ? "icon" : "lg"}
                pending={pending === "skip"}
                onClick={() =>
                  run("skip", {
                    type: "advance",
                    itemId: current.id,
                    reason: "skipped",
                  })
                }
              >
                {compact && pending === "skip" ? null : (
                  <SkipForwardIcon aria-hidden />
                )}
                <span className={compact ? "sr-only" : undefined}>Skip</span>
              </Button>
            </div>
            {view.onScreen && !compact ? (
              <Volume level={view.volume} send={send} />
            ) : null}
          </div>
        ) : null}
      </div>
      {current && controls && view.onScreen && compact ? (
        <Volume level={view.volume} send={send} />
      ) : null}
      <FormError message={error} />
      <StatusLine status={status} onTapToPlay={onTapToPlay} />
    </div>
  );
}

/** Runs one command at a time from a set of buttons, remembering which and what went wrong. */
function useCommand(send: Send) {
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  return {
    pending,
    error,
    async run(which: string, command: ClientCommand) {
      setPending(which);
      setError(await send(command));
      setPending(null);
    },
  };
}

/** How much one press of Quieter or Louder changes the TV's volume. */
const VOLUME_STEP = 10;

/** The TV's volume, in steps. */
function Volume({ level, send }: { level: number; send: Send }) {
  const { pending, error, run } = useCommand(send);
  return (
    <div
      role="group"
      aria-label={`TV volume ${level}%`}
      className="flex flex-wrap items-center gap-3"
    >
      <Button
        size="icon"
        aria-label="Quieter"
        pending={pending === "quieter"}
        disabled={level <= 0}
        onClick={() =>
          run("quieter", {
            type: "volume",
            level: Math.max(0, level - VOLUME_STEP),
          })
        }
      >
        {pending === "quieter" ? null : <Volume1Icon aria-hidden />}
      </Button>
      <span className="min-w-14 text-center text-lg font-bold tabular-nums">
        {level}%
      </span>
      <Button
        size="icon"
        aria-label="Louder"
        pending={pending === "louder"}
        disabled={level >= 100}
        onClick={() =>
          run("louder", {
            type: "volume",
            level: Math.min(100, level + VOLUME_STEP),
          })
        }
      >
        {pending === "louder" ? null : <Volume2Icon aria-hidden />}
      </Button>
      <FormError message={error} />
    </div>
  );
}

/** What the player needs the host to know; silent while all is well. */
function StatusLine({
  status,
  onTapToPlay,
}: {
  status: PlaybackStatus;
  onTapToPlay: () => void;
}) {
  if (status.kind === "needs-tap")
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button variant="primary" size="lg" onClick={onTapToPlay}>
          <PlayIcon aria-hidden />
          Turn the sound on
        </Button>
        <p className="min-w-0 flex-1 basis-60 text-muted-foreground">
          No sound yet? Browsers wait for a tap after a reload.
        </p>
      </div>
    );
  if (status.kind === "unplayable")
    return (
      <p role="alert" className="text-danger lg:text-lg">
        This one can&rsquo;t be played here. Moving on…
      </p>
    );
  if (status.kind === "broken")
    return (
      <p role="alert" className="text-danger lg:text-lg">
        {status.message}
      </p>
    );
  return null;
}
