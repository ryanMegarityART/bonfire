/** A song a provider can play. Plain data: safe to store and to send to every phone. */
export interface Track {
  /** Id of the provider that plays it (see `ProviderRegistry`). */
  provider: string;
  /** The provider's own id for the song, already validated by that provider. */
  id: string;
  title: string;
  artist: string;
  /** Cover image, built by the provider (never a guest's text); null when it has none. */
  artworkUrl: string | null;
}

/** True when both are the same song on the same provider. */
export function sameTrack(
  a: Pick<Track, "provider" | "id">,
  b: Pick<Track, "provider" | "id">,
): boolean {
  return a.provider === b.provider && a.id === b.id;
}
