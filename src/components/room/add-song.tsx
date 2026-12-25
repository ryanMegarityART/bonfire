"use client";

import { PlusIcon, SearchIcon } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { FormError, TextField } from "@/components/ui/text-field";
import type { Track } from "@/core";
import { Artwork } from "./artwork";

/** Adds songs by link and, when the server can search, by name. */
export function AddSong({
  add,
  search,
  buttonVariant = "primary",
}: {
  /** Resolves to a message for the person, or null when the song was added. */
  add: (link: string) => Promise<string | null>;
  /** Null hides the search box. Rejects with a readable message. */
  search: ((query: string) => Promise<Track[]>) | null;
  /** "outline" where adding is not the main thing to do, as on the host screen. */
  buttonVariant?: "primary" | "outline";
}) {
  const [link, setLink] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState(false);

  async function submit(text: string): Promise<boolean> {
    setPending(true);
    setError(null);
    setAdded(false);
    const problem = await add(text);
    setPending(false);
    setError(problem);
    setAdded(!problem);
    return !problem;
  }

  async function submitLink(event: FormEvent) {
    event.preventDefault();
    if (!link.trim()) return setError("Paste a YouTube link first.");
    if (await submit(link)) setLink("");
  }

  return (
    <section aria-label="Add a song" className="grid grid-cols-1 gap-4">
      {search ? (
        <SearchSongs
          search={search}
          pending={pending}
          onPick={(track) => submit(`https://youtu.be/${track.id}`)}
        />
      ) : null}
      <form onSubmit={submitLink} noValidate className="grid gap-2">
        <TextField
          label="Add a song: paste its YouTube link"
          value={link}
          onChange={(e) => {
            setLink(e.target.value);
            setError(null);
            setAdded(false);
          }}
          inputMode="url"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="https://youtu.be/…"
        />
        <Button
          type="submit"
          variant={buttonVariant}
          size="lg"
          pending={pending}
        >
          {pending ? null : <PlusIcon aria-hidden />}
          Add song
        </Button>
      </form>
      <FormError message={error} />
      <p role="status" className="text-secondary empty:hidden">
        {added ? "Added to the queue." : ""}
      </p>
    </section>
  );
}

function SearchSongs({
  search,
  pending,
  onPick,
}: {
  search: (query: string) => Promise<Track[]>;
  pending: boolean;
  onPick: (track: Track) => Promise<boolean>;
}) {
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tracks, setTracks] = useState<Track[] | null>(null);

  // On submit only, never while typing: every search costs quota.
  async function submit(event: FormEvent) {
    event.preventDefault();
    setSearching(true);
    setError(null);
    try {
      setTracks(await search(query));
    } catch (e) {
      setTracks(null);
      setError(e instanceof Error ? e.message : "Search failed. Try again.");
    }
    setSearching(false);
  }

  return (
    <div className="grid gap-2">
      <form onSubmit={submit} role="search" className="grid gap-2">
        <TextField
          label="Search for a song"
          type="search"
          enterKeyHint="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          maxLength={100}
          autoComplete="off"
        />
        <Button type="submit" size="lg" pending={searching}>
          {searching ? null : <SearchIcon aria-hidden />}
          Search
        </Button>
      </form>
      <FormError message={error} />
      {tracks?.length === 0 ? (
        <p className="text-muted-foreground">
          Nothing found. Try the artist and the title.
        </p>
      ) : null}
      {tracks?.length ? (
        <ul aria-label="Search results">
          {tracks.map((track) => (
            <li
              key={track.id}
              className="flex items-center gap-3 border-b border-border py-3 last:border-b-0"
            >
              <Artwork track={track} className="w-20" />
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
                onClick={async () => {
                  if (await onPick(track)) setTracks(null);
                }}
              >
                Add
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
