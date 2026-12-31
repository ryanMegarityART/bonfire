"use client";

import { useState } from "react";
import { Brand } from "@/components/brand";
import { FormError } from "@/components/ui/text-field";
import type { Track } from "@/core";
import type { ClientCommand, RoomView } from "@/server/service";
import { AddSong } from "./add-song";
import { Artwork } from "./artwork";
import { Notices } from "./notices";
import { SongRow } from "./song-row";
import { VoteButtons } from "./vote-buttons";

/** The party on a guest's phone: what's playing, adding songs, and voting on the queue. */
export function GuestView({
  view,
  offline,
  send,
  add,
  search,
}: {
  view: RoomView;
  offline: boolean;
  send: (command: ClientCommand) => Promise<string | null>;
  add: (link: string) => Promise<string | null>;
  search: (query: string) => Promise<Track[]>;
}) {
  const [voteError, setVoteError] = useState<string | null>(null);

  return (
    <main className="safe-x safe-top safe-bottom mx-auto grid min-h-dvh grid-cols-1 w-full max-w-xl content-start gap-7">
      <header className="flex items-center justify-between gap-4">
        <Brand />
        <p className="min-w-0 text-right text-sm text-muted-foreground">
          <span className="block font-bold tracking-widest text-foreground">
            {view.code}
          </span>
          <span className="block truncate">{view.you?.name}</span>
        </p>
      </header>

      <Notices
        notice={view.notice}
        offline={offline}
        screenLost={view.onScreen && view.screenLost === true}
      />
      <NowPlaying view={view} />
      <AddSong add={add} search={view.canSearch ? search : null} />

      <section aria-labelledby="queue-title">
        <h2 id="queue-title" className="text-xl font-bold">
          Up next
        </h2>
        <FormError message={voteError} />
        {view.queue.length ? (
          <ol>
            {view.queue.map((item) => (
              <SongRow key={item.id} item={item}>
                <VoteButtons
                  item={item}
                  onVote={async (vote) =>
                    setVoteError(
                      await send({ type: "vote", itemId: item.id, vote }),
                    )
                  }
                />
              </SongRow>
            ))}
          </ol>
        ) : (
          <p className="mt-2 text-muted-foreground">
            Nothing waiting. The next song could be yours.
          </p>
        )}
      </section>
    </main>
  );
}

function NowPlaying({ view }: { view: RoomView }) {
  const { current } = view;
  return (
    <section aria-labelledby="now-title" className="grid gap-3">
      <h2 id="now-title" className="text-xl font-bold">
        {current && view.paused ? "Paused" : "Now playing"}
      </h2>
      {current ? (
        <div className="flex items-center gap-4">
          <Artwork track={current.track} className="w-32 rounded-lg" />
          <div className="min-w-0">
            <p className="line-clamp-3 text-lg leading-snug font-bold break-words">
              {current.track.title}
            </p>
            <p className="truncate text-muted-foreground">
              {current.track.artist}
            </p>
            <p className="truncate text-sm text-muted-foreground">
              Added by {current.yours ? "you" : current.addedBy}
            </p>
          </div>
        </div>
      ) : (
        <p className="text-muted-foreground">
          {view.started
            ? "It's quiet. Add a song and it plays straight away."
            : "The host hasn't started the music yet. Add songs and vote while you wait."}
        </p>
      )}
    </section>
  );
}
