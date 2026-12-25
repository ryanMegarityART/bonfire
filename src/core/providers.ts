import type { Track } from "./track";

/** Why a song cannot be added, in terms a guest can act on. */
export type LookupFailure =
  /** No such song, or it is private. */
  | "not-found"
  /** It exists, but its owner does not let other sites play it. */
  | "not-playable"
  /** The provider did not answer properly; trying again may work. */
  | "unavailable";

/** The result of asking a provider about one song. */
export type LookupResult =
  { ok: true; track: Track } | { ok: false; reason: LookupFailure };

/** A music service. Adding one means registering another of these; the party rules do not change. */
export interface MusicProvider {
  /** Stable id stored with every track, e.g. "youtube". */
  readonly id: string;
  /** The song id in a pasted link or shared text, strictly validated; null when it is not this provider's. */
  parseLink(text: string): string | null;
  /** Looks up title and artist for an id from `parseLink`. Reports failures as results, never throws for them. */
  lookup(trackId: string): Promise<LookupResult>;
}

/** Text search for songs. Optional: a party works without one, by pasting links. */
export interface SearchProvider {
  /** Songs matching `query`, best first. Throws when the service fails or its quota has run out. */
  search(query: string): Promise<Track[]>;
}

/** A song link recognised by one of the registered providers. */
export interface ResolvedLink {
  provider: MusicProvider;
  trackId: string;
}

/** The music services this party can play. */
export class ProviderRegistry {
  private readonly providers = new Map<string, MusicProvider>();

  /** Adds a provider; throws if its id is already taken. Returns the registry, for chaining. */
  register(provider: MusicProvider): this {
    if (this.providers.has(provider.id))
      throw new Error(
        `music provider "${provider.id}" is already registered; give each provider its own id`,
      );
    this.providers.set(provider.id, provider);
    return this;
  }

  /** The first provider that recognises `text`, with the song id it found; null when none does. */
  resolve(text: string): ResolvedLink | null {
    for (const provider of this.providers.values()) {
      const trackId = provider.parseLink(text);
      if (trackId !== null) return { provider, trackId };
    }
    return null;
  }
}
