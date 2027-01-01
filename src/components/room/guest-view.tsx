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
    // Exactly the screen's height: only the queue (or the search results) scrolls. On a screen too small for
    // that, or with very large text, the page scrolls instead and nothing is cut off.
    <main className="group/party safe-x safe-top mx-auto flex h-dvh w-full max-w-xl flex-col gap-3">
      <header className="flex shrink-0 items-center justify-between gap-4">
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

      <section
        aria-labelledby="queue-title"
        className="flex min-h-32 flex-1 flex-col group-has-data-results/party:hidden"
      >
        <h2 id="queue-title" className="shrink-0 text-lg font-bold">
          Up next
        </h2>
        <FormError message={voteError} />
        {view.queue.length ? (
          <ol
            // Focusable, so a keyboard can scroll it.
            tabIndex={0}
            aria-labelledby="queue-title"
            className="min-h-0 flex-1 relative overflow-y-auto overscroll-contain rounded-md"
          >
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
          <p className="text-muted-foreground">
            Nothing waiting. The next song could be yours.
          </p>
        )}
      </section>

      <div className="-mx-5 flex shrink-0 flex-col border-t border-border px-5 pt-3 pb-[max(0.75rem,var(--safe-bottom))] group-has-data-results/party:min-h-64 group-has-data-results/party:flex-1">
        <AddSong
          add={add}
          search={view.canSearch ? search : null}
          messagesFirst
          className="flex-1 justify-end"
        />
      </div>
    </main>
  );
}

function NowPlaying({ view }: { view: RoomView }) {
  const { current } = view;
  return (
    <section
      aria-labelledby="now-title"
      className="flex shrink-0 items-center gap-3 rounded-xl border border-border bg-surface p-3"
    >
      {current ? (
        <Artwork track={current.track} className="w-24 rounded-lg" />
      ) : null}
      <div className="min-w-0">
        <h2
          id="now-title"
          className="text-sm font-semibold text-muted-foreground"
        >
          {current && view.paused ? "Paused" : "Now playing"}
        </h2>
        {current ? (
          <>
            <p className="line-clamp-2 leading-snug font-bold break-words">
              {current.track.title}
            </p>
            <p className="truncate text-sm text-muted-foreground">
              {current.track.artist ? `${current.track.artist}, ` : ""}added by{" "}
              {current.yours ? "you" : current.addedBy}
            </p>
          </>
        ) : (
          <p>
            {view.started
              ? "It's quiet. Add a song and it plays straight away."
              : "The host hasn't started the music yet. Add songs and vote while you wait."}
          </p>
        )}
      </div>
    </section>
  );
}
