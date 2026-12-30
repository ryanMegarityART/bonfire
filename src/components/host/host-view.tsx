"use client";

import { PauseIcon, PlayIcon, SkipForwardIcon, Trash2Icon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Brand } from "@/components/brand";
import { AddSong } from "@/components/room/add-song";
import { Notices } from "@/components/room/notices";
import { SongRow } from "@/components/room/song-row";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { FormError } from "@/components/ui/text-field";
import type { Track } from "@/core";
import type { PlaybackStatus } from "@/player/playback";
import type { ClientCommand, RoomView } from "@/server/service";
import { GuestList } from "./guest-list";
import { Invite } from "./invite";
import { PlayerElsewhere } from "./player-elsewhere";

/**
 * The big screen: player, what's playing, the way in, and the queue with the host's controls. Everything
 * sits beside or below the player, never over it (YouTube's terms).
 */
export function HostView({
  view,
  offline,
  status,
  player,
  send,
  add,
  search,
  onStart,
  onTapToPlay,
  onTakeOver,
  onEnd,
}: {
  view: RoomView;
  offline: boolean;
  status: PlaybackStatus;
  /** The player's own element; only shown once the music has started. */
  player: ReactNode;
  send: (command: ClientCommand) => Promise<string | null>;
  add: (link: string) => Promise<string | null>;
  search: (query: string) => Promise<Track[]>;
  onStart: () => Promise<string | null>;
  onTapToPlay: () => void;
  /**
   * Set while another tab plays the music: moves it here. Until then this tab has no player, Pause or Skip,
   * so nothing here acts on a player that is out of sight.
   */
  onTakeOver: (() => void) | null;
  /** Ends the party for everyone. */
  onEnd: () => Promise<string | null>;
}) {
  const { current } = view;

  return (
    <main className="safe-x safe-top safe-bottom mx-auto grid w-full max-w-[110rem] grid-cols-1 content-start gap-x-10 gap-y-6 lg:grid-rows-[auto_auto_1fr] lg:grid-cols-[minmax(0,1.65fr)_minmax(22rem,1fr)]">
      <header className="flex items-center justify-between gap-4 lg:col-span-2">
        <Brand />
        <p className="text-muted-foreground 2xl:text-xl">
          {view.guests === 1 ? "1 guest" : `${view.guests} guests`}
        </p>
      </header>

      <div className="grid grid-cols-1 content-start gap-5">
        <Notices notice={view.notice} offline={offline} />
        {onTakeOver ? (
          <PlayerElsewhere onTakeOver={onTakeOver} />
        ) : (
          (player ?? (
            <StartPanel waiting={view.queue.length} onStart={onStart} />
          ))
        )}
        {view.started ? (
          <div className="grid grid-cols-1 gap-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0 flex-1 basis-72">
                <h1 className="line-clamp-2 text-2xl leading-tight font-bold break-words 2xl:text-4xl">
                  {current ? current.track.title : "The queue is empty"}
                </h1>
                <p className="text-lg text-muted-foreground 2xl:text-2xl">
                  {current
                    ? `${current.track.artist ? `${current.track.artist}, ` : ""}added by ${current.yours ? "you" : current.addedBy}`
                    : "The next song added plays straight away."}
                </p>
              </div>
              {current && !onTakeOver ? (
                <Controls view={view} currentId={current.id} send={send} />
              ) : null}
            </div>
            <StatusLine status={status} onTapToPlay={onTapToPlay} />
          </div>
        ) : null}
      </div>

      <div className="grid grid-cols-1 content-start gap-8 lg:row-span-2">
        <Invite code={view.code} />
        <section aria-labelledby="queue-title">
          <h2 id="queue-title" className="text-xl font-bold 2xl:text-3xl">
            Up next
          </h2>
          {view.queue.length ? (
            <ol>
              {view.queue.map((item) => (
                <SongRow key={item.id} item={item}>
                  <span className="min-w-6 text-center text-lg font-bold tabular-nums">
                    <span className="sr-only">Score </span>
                    {item.score}
                  </span>
                  <ConfirmButton
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove ${item.track.title}`}
                    title="Remove this song?"
                    description={`“${item.track.title}” leaves the queue, with its votes.`}
                    confirmLabel="Remove"
                    onConfirm={() => send({ type: "remove", itemId: item.id })}
                  >
                    <Trash2Icon aria-hidden />
                  </ConfirmButton>
                </SongRow>
              ))}
            </ol>
          ) : (
            <p className="mt-2 text-muted-foreground 2xl:text-xl">
              Nothing waiting. Scan the code to add the first song.
            </p>
          )}
        </section>
      </div>

      <div className="grid grid-cols-1 content-start gap-6 border-t border-border pt-5">
        <AddSong
          add={add}
          search={view.canSearch ? search : null}
          buttonVariant="outline"
        />
        <GuestList
          guests={view.guestList ?? []}
          onRemove={(memberId) => send({ type: "remove-guest", memberId })}
        />
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-border pt-5">
          <p className="min-w-0 flex-1 basis-60 text-muted-foreground">
            Left alone, a party ends by itself after 48 hours.
          </p>
          <ConfirmButton
            title="End the party?"
            description="The music stops, everyone leaves, and the queue is gone for good."
            confirmLabel="End party"
            onConfirm={onEnd}
          >
            End party
          </ConfirmButton>
        </div>
      </div>
    </main>
  );
}

function StartPanel({
  waiting,
  onStart,
}: {
  waiting: number;
  onStart: () => Promise<string | null>;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <section className="grid aspect-video min-h-72 w-full content-center justify-items-center gap-4 rounded-xl border border-border bg-surface p-6 text-center">
      <h1 className="text-3xl font-bold 2xl:text-5xl">Ready when you are</h1>
      <p className="max-w-[44ch] text-lg text-muted-foreground 2xl:text-2xl">
        {waiting
          ? `${waiting === 1 ? "1 song is" : `${waiting} songs are`} waiting. The top one plays first.`
          : "Let people scan the code and add songs, or start now and the first song plays when it arrives."}
      </p>
      <Button
        variant="primary"
        size="lg"
        pending={pending}
        className="2xl:min-h-20 2xl:px-10 2xl:text-3xl"
        onClick={async () => {
          setPending(true);
          setError(await onStart());
          setPending(false);
        }}
      >
        {pending ? null : <PlayIcon aria-hidden />}
        Start the music
      </Button>
      <FormError message={error} />
    </section>
  );
}

function Controls({
  view,
  currentId,
  send,
}: {
  view: RoomView;
  currentId: string;
  send: (command: ClientCommand) => Promise<string | null>;
}) {
  const [pending, setPending] = useState<"pause" | "skip" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(which: "pause" | "skip", command: ClientCommand) {
    setPending(which);
    setError(await send(command));
    setPending(null);
  }

  return (
    <div className="grid gap-2">
      <div className="flex gap-3">
        <Button
          size="lg"
          pending={pending === "pause"}
          onClick={() => run("pause", { type: "pause", paused: !view.paused })}
        >
          {view.paused ? <PlayIcon aria-hidden /> : <PauseIcon aria-hidden />}
          {view.paused ? "Resume" : "Pause"}
        </Button>
        <Button
          size="lg"
          pending={pending === "skip"}
          onClick={() =>
            run("skip", {
              type: "advance",
              itemId: currentId,
              reason: "skipped",
            })
          }
        >
          <SkipForwardIcon aria-hidden />
          Skip
        </Button>
      </div>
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
      <div className="flex flex-wrap items-center gap-4">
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
      <p role="alert" className="text-lg text-danger">
        This one can&rsquo;t be played here. Moving on…
      </p>
    );
  if (status.kind === "broken")
    return (
      <p role="alert" className="text-lg text-danger">
        {status.message}
      </p>
    );
  return null;
}
