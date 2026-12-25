/** What PlayerClaim needs from the browser, injected so tests can fake it. */
export interface PlayerClaimDeps {
  /** The Web Locks API; undefined where the browser lacks it (or the page is not on https). */
  locks: Pick<LockManager, "request"> | undefined;
  /** Lock name: tabs with the same name share one player. */
  name: string;
  isVisible(): boolean;
  /** Called with whether this tab is the one that plays, first once known and then on every change. */
  onChange(here: boolean): void;
}

/**
 * Lets one of a browser's tabs play a party's music. The first tab gets it; the others wait, and one that is
 * being looked at takes over when the playing tab closes. A hidden tab does not wait, so reloading the
 * playing tab does not move the music out of sight. Without Web Locks every tab plays.
 */
export class PlayerClaim {
  private here: boolean | null = null;
  private stopped = false;
  /** Which request counts: an older one that ends later is ignored. */
  private attempt = 0;
  private waiting: AbortController | null = null;
  private release: (() => void) | null = null;

  constructor(private readonly deps: PlayerClaimDeps) {}

  /** Asks for the player. Call once. */
  start(): void {
    if (this.deps.locks) void this.request({ ifAvailable: true });
    else this.set(true);
  }

  /** Takes the player from whichever tab has it. */
  takeOver(): void {
    if (this.stopped || this.here) return;
    this.waiting?.abort();
    this.waiting = null;
    void this.request({ steal: true });
  }

  /** Call when the page is shown or hidden. */
  visibilityChanged(): void {
    if (this.stopped || this.here !== false) return;
    if (!this.deps.isVisible()) this.waiting?.abort();
    else if (!this.waiting) this.wait();
  }

  /** Gives the player up, for good. */
  stop(): void {
    this.stopped = true;
    this.waiting?.abort();
    this.release?.();
  }

  private wait(): void {
    this.waiting = new AbortController();
    void this.request({ signal: this.waiting.signal });
  }

  /** Runs one lock request until the lock is given up, taken by another tab, or not granted. */
  private async request(options: LockOptions): Promise<void> {
    const attempt = ++this.attempt;
    try {
      await this.deps.locks!.request(this.deps.name, options, (lock) => {
        if (!lock || this.stopped || attempt !== this.attempt) return;
        this.waiting = null;
        this.set(true);
        return new Promise<void>((resolve) => (this.release = resolve));
      });
    } catch (error) {
      // AbortError: we stopped waiting, or another tab took over. Anything else means locks do not work here.
      if ((error as Error | null)?.name !== "AbortError") {
        console.error("could not check for other host tabs:", error);
        if (attempt === this.attempt) this.set(true);
        return;
      }
    }
    if (this.stopped || attempt !== this.attempt) return;
    this.waiting = null;
    this.set(false);
    if (this.deps.isVisible()) this.wait();
  }

  private set(here: boolean): void {
    if (this.stopped || this.here === here) return;
    this.here = here;
    this.deps.onChange(here);
  }
}
