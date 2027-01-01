"use client";

import { PlusIcon, SearchIcon, XIcon } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { FormError, TextField } from "@/components/ui/text-field";
import { looksLikeLink, youTubeLinkTo, type Track } from "@/core";
import { cn } from "@/lib/utils";
import { Artwork } from "./artwork";

/**
 * Adds songs from one box and one button: a pasted link is added, and anything else is searched for when the
 * server can search. While results show, its section carries `data-results`, so a page short of room can
 * hide what is behind them; the list scrolls inside whatever height it is given.
 */
export function AddSong({
  add,
  search,
  buttonVariant = "primary",
  messagesFirst = false,
  className,
}: {
  /** Resolves to a message for the person, or null when the song was added. */
  add: (link: string) => Promise<string | null>;
  /** Null when only links can be added. Rejects with a readable message. */
  search: ((query: string) => Promise<Track[]>) | null;
  /** "outline" where adding is not the main thing to do, as on the host screen. */
  buttonVariant?: "primary" | "outline";
  /** Answers and results above the box, for a box at the bottom of the screen. */
  messagesFirst?: boolean;
  className?: string;
}) {
  const [text, setText] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState(false);
  const [tracks, setTracks] = useState<Track[] | null>(null);
  const searches = search !== null && !looksLikeLink(text);

  async function addLink(link: string) {
    setPending(true);
    setError(null);
    setAdded(false);
    let problem: string | null;
    try {
      problem = await add(link);
    } catch (e) {
      console.error("Adding a song failed:", e);
      problem = "Couldn't add that song. Try again.";
    } finally {
      setPending(false);
    }
    setError(problem);
    if (problem) return;
    setAdded(true);
    setTracks(null);
    setText("");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setAdded(false);
    if (!text.trim())
      return setError(
        search
          ? "Type a song's name, or paste its YouTube link."
          : "Paste a YouTube link first.",
      );
    if (!searches || !search) return addLink(text);
    // On submit only, never while typing: every search costs quota.
    setPending(true);
    setError(null);
    try {
      setTracks(await search(text));
    } catch (e) {
      setTracks(null);
      setError(e instanceof Error ? e.message : "Search failed. Try again.");
    }
    setPending(false);
  }

  const form = (
    <form
      key="form"
      onSubmit={submit}
      role={search ? "search" : undefined}
      noValidate
      className="flex shrink-0 gap-2"
    >
      <TextField
        label={
          search
            ? "Search for a song, or paste its YouTube link"
            : "Add a song: paste its YouTube link"
        }
        hideLabel
        placeholder={search ? "Search or paste a link" : "Paste a YouTube link"}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setError(null);
          setAdded(false);
        }}
        inputMode={search ? "search" : "url"}
        enterKeyHint={searches ? "search" : "done"}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
      />
      <Button
        type="submit"
        variant={buttonVariant}
        size="lg"
        className="px-4"
        aria-label={searches ? "Search" : "Add song"}
        pending={pending}
      >
        {pending ? null : searches ? (
          <SearchIcon aria-hidden />
        ) : (
          <PlusIcon aria-hidden />
        )}
        {searches ? "Search" : "Add"}
      </Button>
    </form>
  );
  const messages = (
    <div
      key="messages"
      className={cn(
        // Each keeps its own distance from the box, so with nothing to say there is no gap.
        "flex min-h-0 flex-col",
        messagesFirst ? "*:mb-2" : "*:mt-2",
      )}
    >
      {tracks ? (
        <Results
          tracks={tracks}
          pending={pending}
          onPick={(track) => addLink(youTubeLinkTo(track.id))}
          onClose={() => setTracks(null)}
        />
      ) : null}
      <FormError message={error} />
      <p role="status" className="text-secondary empty:hidden">
        {added ? "Added to the queue." : ""}
      </p>
    </div>
  );

  return (
    <section
      aria-label="Add a song"
      data-results={tracks ? "" : undefined}
      className={cn("flex min-h-0 flex-col", className)}
    >
      {messagesFirst ? [messages, form] : [form, messages]}
    </section>
  );
}

/** What a search found, each with its own Add. */
function Results({
  tracks,
  pending,
  onPick,
  onClose,
}: {
  tracks: Track[];
  pending: boolean;
  onPick: (track: Track) => void;
  onClose: () => void;
}) {
  return (
    <>
      <div className="flex shrink-0 items-center justify-between gap-4">
        <h3 className="text-lg font-bold">
          {/* On a child: role="status" on the heading itself would replace its heading role. */}
          <span role="status">
            {tracks.length ? "Results" : "Nothing found"}
          </span>
        </h3>
        <Button
          variant="ghost"
          size="icon"
          className="-mr-3 landscape:mr-0"
          aria-label="Close results"
          onClick={onClose}
        >
          <XIcon aria-hidden />
        </Button>
      </div>
      {tracks.length ? (
        <ul
          aria-label="Search results"
          className="min-h-0 relative overflow-y-auto overscroll-contain"
        >
          {tracks.map((track) => (
            <li
              key={track.id}
              className="flex items-center gap-3 border-b border-border py-2 last:border-b-0"
            >
              <Artwork track={track} className="w-16 sm:w-20" />
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 leading-snug font-semibold break-words">
                  {track.title}
                </p>
                <p className="truncate text-sm text-muted-foreground">
                  {track.artist}
                </p>
              </div>
              <Button
                aria-label={`Add ${track.title}`}
                disabled={pending}
                onClick={() => onPick(track)}
              >
                Add
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">Try the artist and the title.</p>
      )}
    </>
  );
}
