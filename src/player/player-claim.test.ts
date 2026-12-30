import { afterEach, describe, expect, it, vi } from "vitest";
import { PlayerClaim, type PlayerClaimDeps } from "./player-claim";

/** The parts of the Web Locks API the claim uses, for one lock name. */
class FakeLocks {
  private holder: { reject: (e: Error) => void } | null = null;
  private queue: { grant: () => void }[] = [];

  request = ((
    _name: string,
    options: LockOptions,
    run: LockGrantedCallback<unknown>,
  ) =>
    new Promise<unknown>((resolve, reject) => {
      const grant = () => {
        const holder = { reject };
        this.holder = holder;
        void Promise.resolve(run({ name: "x", mode: "exclusive" })).then(
          (value) => {
            if (this.holder === holder) {
              this.holder = null;
              this.queue.shift()?.grant();
            }
            resolve(value);
          },
        );
      };
      const aborted = () => new DOMException("aborted", "AbortError");
      if (options.steal) {
        this.holder?.reject(aborted());
        grant();
      } else if (!this.holder) grant();
      else if (options.ifAvailable) resolve(run(null));
      else {
        const entry = { grant };
        this.queue.push(entry);
        options.signal?.addEventListener("abort", () => {
          if (!this.queue.includes(entry)) return;
          this.queue = this.queue.filter((e) => e !== entry);
          reject(aborted());
        });
      }
    })) as LockManager["request"];
}

function tab(locks: PlayerClaimDeps["locks"], visible = true) {
  const state = { here: null as boolean | null, visible };
  const claim = new PlayerClaim({
    locks,
    name: "x",
    isVisible: () => state.visible,
    onChange: (here) => (state.here = here),
  });
  claim.start();
  return {
    state,
    claim,
    show(next: boolean) {
      state.visible = next;
      claim.visibilityChanged();
    },
  };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const playing = (...tabs: ReturnType<typeof tab>[]) =>
  tabs.map((t) => t.state.here);

afterEach(() => void vi.restoreAllMocks());

describe("PlayerClaim", () => {
  it("lets the first tab play, and the next one when it closes", async () => {
    const locks = new FakeLocks();
    const [a, b] = [tab(locks), tab(locks)];
    await settle();
    expect(playing(a, b)).toEqual([true, false]);
    a.claim.stop();
    await settle();
    expect(b.state.here).toBe(true);
  });

  it("moves to the tab that asks for it, and back", async () => {
    const locks = new FakeLocks();
    const [a, b] = [tab(locks), tab(locks)];
    await settle();
    b.claim.takeOver();
    await settle();
    expect(playing(a, b)).toEqual([false, true]);
    a.claim.takeOver();
    await settle();
    expect(playing(a, b)).toEqual([true, false]);
    a.claim.stop();
    await settle();
    expect(b.state.here).toBe(true);
  });

  it("does not move to a hidden tab until it is shown", async () => {
    const locks = new FakeLocks();
    const [a, b] = [tab(locks), tab(locks)];
    await settle();
    b.show(false);
    await settle();
    a.claim.stop();
    await settle();
    expect(b.state.here).toBe(false);
    // Reloading the playing tab gets the music back.
    const reloaded = tab(locks);
    await settle();
    expect(playing(reloaded, b)).toEqual([true, false]);
    reloaded.claim.stop();
    b.show(true);
    await settle();
    expect(b.state.here).toBe(true);
  });

  it("plays when the browser cannot tell tabs apart", async () => {
    expect(tab(undefined).state.here).toBe(true);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const refusing = tab({
      request: () => Promise.reject(new DOMException("no", "SecurityError")),
    } as PlayerClaimDeps["locks"]);
    await settle();
    expect(refusing.state.here).toBe(true);
  });
});
