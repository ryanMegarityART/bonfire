import type { AdvanceReason, PartyView, PauseReason } from "@/core";
import type { Player, PlayerEvents, PlayerFactory } from "./player";
import type { PositionMemory } from "./position";

/** What the host screen says about the player. */
export type PlaybackStatus =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "playing" }
  | { kind: "paused" }
  /** Nothing has started: probably the browser wants a tap. */
  | { kind: "needs-tap" }
  /** The current song will not play; moving on by itself. */
  | { kind: "unplayable" }
  /** Several songs in a row would not play here: paused, songs kept, until the host resumes. */
  | { kind: "failing" }
  | { kind: "broken"; message: string };

/** The part of the party the player follows. */
export type PlaybackView = Pick<PartyView, "paused"> & {
  current: { id: string; track: { id: string } } | null;
  /** The party's volume, 0 to 100; absent leaves the player's own. */
  volume?: number;
};

/** What the controller needs from outside. */
export interface PlaybackDeps {
  createPlayer: PlayerFactory;
  positions: PositionMemory;
  /** Asks the server to move on from `itemId`; false when the request failed and should be repeated. */
  advance(itemId: string, reason: AdvanceReason): Promise<boolean>;
  /**
   * Tells the server the host paused or resumed with the player's own buttons, or (with `reason`
   * "failing") that this player stopped because songs keep failing.
   */
  setPaused(paused: boolean, reason?: PauseReason): void;
  onStatus(status: PlaybackStatus): void;
}

/** With no sound after this long, offer a button. An advert may be loading, so it only offers. */
export const NEEDS_TAP_AFTER_MS = 7_000;
/** Long enough to read why a song is being passed over. */
export const UNPLAYABLE_PAUSE_MS = 4_000;
/**
 * At this many songs in a row that fail, the fault is probably here (network, an old TV browser) and not in
 * the songs: pause and keep the rest of the queue, instead of burning through everyone's songs.
 */
export const FAILURES_BEFORE_PAUSE = 3;
/** YouTube reports a pause when seeking and just before a song ends; only a lasting one counts. */
export const PAUSE_SETTLE_MS = 1_000;
const SAVE_POSITION_EVERY_MS = 3_000;
/** An "ended" this soon after loading, with nothing played, belongs to the song before. */
const STALE_END_MS = 2_000;

/**
 * Keeps a Player in step with the party. The server decides what plays; this follows it, and reports
 * when a song ends or cannot be played. Repeating a report is safe: each names the item it is about,
 * and the server only moves on from the song that is current.
 */
export class PlaybackController {
  private readonly player: Player;
  private item: string | null = null;
  private paused = false;
  private volume: number | undefined;
  private heard = false;
  private loadedAt = 0;
  private finishing = false;
  private failuresInARow = 0;
  /** Paused because songs kept failing: resuming loads the song again rather than playing a dead one. */
  private stoppedFailing = false;
  private destroyed = false;
  private tapTimer: ReturnType<typeof setTimeout> | undefined;
  private pauseTimer: ReturnType<typeof setTimeout> | undefined;
  private moveOnTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly saveTimer: ReturnType<typeof setInterval>;

  constructor(private readonly deps: PlaybackDeps) {
    this.player = deps.createPlayer(this.events());
    this.saveTimer = setInterval(
      () => this.savePosition(),
      SAVE_POSITION_EVERY_MS,
    );
  }

  /** Follows the latest view of the party. Call it with every new view. */
  sync(view: PlaybackView): void {
    if (this.destroyed) return;
    if (view.volume !== undefined && view.volume !== this.volume) {
      this.volume = view.volume;
      this.player.setVolume(view.volume);
    }
    if (view.current?.id !== (this.item ?? undefined)) this.change(view);
    else if (view.current && view.paused !== this.paused) {
      this.paused = view.paused;
      if (view.paused) this.player.pause();
      else if (this.stoppedFailing) {
        // The host resumed: try this song again, and stop again at its next failure.
        this.failuresInARow = FAILURES_BEFORE_PAUSE - 1;
        this.change(view);
      } else this.resume();
    }
  }

  /** Where the current song is, for handing over to another screen; null when nothing is heard. */
  position(): { itemId: string; seconds: number; duration: number } | null {
    if (!this.item || !this.heard) return null;
    const position = this.player.position();
    return position ? { itemId: this.item, ...position } : null;
  }

  /** Starts the sound from a tap on the page, which is what browsers insist on. */
  resume(): void {
    if (!this.item) return;
    this.player.play();
    this.watchForSilence();
  }

  destroy(): void {
    this.destroyed = true;
    this.savePosition();
    this.clearTimers();
    clearInterval(this.saveTimer);
    this.player.destroy();
  }

  private change(view: PlaybackView): void {
    this.clearTimers();
    this.finishing = false;
    this.stoppedFailing = false;
    this.heard = false;
    this.paused = view.paused;
    this.item = view.current?.id ?? null;
    if (!view.current) {
      this.player.stop();
      this.deps.onStatus({ kind: "idle" });
      return;
    }
    this.loadedAt = Date.now();
    const start = this.deps.positions.read(view.current.id);
    this.player.load(view.current.track.id, start, !view.paused);
    this.deps.onStatus({ kind: view.paused ? "paused" : "loading" });
    if (!view.paused) this.watchForSilence();
  }

  private events(): PlayerEvents {
    const about = (handle: () => void) => () => {
      if (!this.destroyed && this.item) handle();
    };
    return {
      playing: about(() => {
        this.heard = true;
        this.failuresInARow = 0;
        clearTimeout(this.tapTimer);
        clearTimeout(this.pauseTimer);
        this.deps.onStatus({ kind: "playing" });
        if (this.paused) {
          this.paused = false;
          this.deps.setPaused(false);
        }
      }),
      paused: about(() => {
        // Sound that never started (a second host tab the browser keeps quiet) must not pause the party.
        if (!this.heard) return;
        clearTimeout(this.pauseTimer);
        this.pauseTimer = setTimeout(() => {
          this.savePosition();
          this.deps.onStatus({ kind: "paused" });
          if (!this.paused) {
            this.paused = true;
            this.deps.setPaused(true);
          }
        }, PAUSE_SETTLE_MS);
      }),
      ended: about(() => {
        if (!this.heard && Date.now() - this.loadedAt < STALE_END_MS) return;
        this.finish("ended", 0);
      }),
      unplayable: about(() => {
        if (this.finishing || this.stoppedFailing) return;
        this.failuresInARow++;
        if (this.failuresInARow >= FAILURES_BEFORE_PAUSE)
          return this.stopFailing();
        this.deps.onStatus({ kind: "unplayable" });
        this.finish("unplayable", UNPLAYABLE_PAUSE_MS);
      }),
      blocked: about(() => {
        clearTimeout(this.tapTimer);
        if (!this.heard) this.deps.onStatus({ kind: "needs-tap" });
      }),
      broken: (message) => {
        if (this.destroyed) return;
        clearTimeout(this.tapTimer);
        this.deps.onStatus({ kind: "broken", message });
      },
    };
  }

  /** Reports the current song as finished after `delay`, once, repeating until the server has heard. */
  private finish(reason: AdvanceReason, delay: number): void {
    if (this.finishing || !this.item) return;
    this.finishing = true;
    clearTimeout(this.tapTimer);
    clearTimeout(this.pauseTimer);
    const item = this.item;
    let retry = 1_000;
    const report = async () => {
      const heard = await this.deps.advance(item, reason).catch(() => false);
      // Moved on meanwhile (here, or through another host tab): nothing left to report.
      if (heard || this.destroyed || this.item !== item) return;
      this.moveOnTimer = setTimeout(report, retry);
      retry = Math.min(retry * 2, 10_000);
    };
    this.moveOnTimer = setTimeout(report, delay);
  }

  /** Stops on the current song, which stays current, and has the party paused until the host resumes. */
  private stopFailing(): void {
    this.stoppedFailing = true;
    clearTimeout(this.tapTimer);
    clearTimeout(this.pauseTimer);
    this.deps.onStatus({ kind: "failing" });
    if (!this.paused) {
      this.paused = true;
      this.deps.setPaused(true, "failing");
    }
  }

  private watchForSilence(): void {
    clearTimeout(this.tapTimer);
    this.tapTimer = setTimeout(
      () => this.deps.onStatus({ kind: "needs-tap" }),
      NEEDS_TAP_AFTER_MS,
    );
  }

  private savePosition(): void {
    if (!this.item || !this.heard || this.finishing) return;
    const position = this.player.position();
    if (position) this.deps.positions.write(this.item, position);
  }

  private clearTimers(): void {
    clearTimeout(this.tapTimer);
    clearTimeout(this.pauseTimer);
    clearTimeout(this.moveOnTimer);
  }
}
