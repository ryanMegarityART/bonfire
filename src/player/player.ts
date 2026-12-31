/** Something that plays one track at a time, such as the YouTube embed. */
export interface Player {
  /** Shows and loads a track from `startSeconds`; plays it when `autoplay`, else waits paused. */
  load(trackId: string, startSeconds: number, autoplay: boolean): void;
  play(): void;
  pause(): void;
  /** Stops, because there is nothing to play. */
  stop(): void;
  /** Sets the volume, 0 to 100. Some devices (iPhones) ignore it and use their own buttons. */
  setVolume(level: number): void;
  /** Where playback is; null when unknown. */
  position(): { seconds: number; duration: number } | null;
  destroy(): void;
}

/** What a Player reports back. All of these are about the track loaded last. */
export interface PlayerEvents {
  playing(): void;
  paused(): void;
  ended(): void;
  /** This track cannot be played here: removed, private, or not allowed in embeds. */
  unplayable(): void;
  /** The browser refused to start sound without a tap. */
  blocked(): void;
  /** The player itself is broken (not the track): it could not load, or refuses this site. */
  broken(message: string): void;
}

/** Makes a Player that reports to `events`. */
export type PlayerFactory = (events: PlayerEvents) => Player;
