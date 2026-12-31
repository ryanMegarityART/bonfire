import type { BrowserContext, Page } from "@playwright/test";

/** What the fake player lets a test see and do. */
interface FakePlayer {
  videoId: string | null;
  start: number;
  state: number;
  volume: number;
  /** YouTube's state 0: the song finished. */
  end(): void;
  /** One of YouTube's error codes, e.g. 150 for "not allowed in embeds". */
  fail(code: number): void;
}

declare global {
  interface Window {
    fakePlayer?: FakePlayer;
    /** Set before the page loads to act like a browser that wants a press before it plays sound. */
    fakeAutoplayBlocked?: boolean;
    /** Set before the page loads to draw something for each video in place of the player's text. */
    fakePlayerPaint?: (element: HTMLElement, videoId: string | null) => void;
    /** Set to act like a browser that cannot play anything: every song fails as it loads. */
    fakeFailAll?: boolean;
  }
}

/** Runs in the page in place of https://www.youtube.com/iframe_api. Plays instantly and silently. */
function installFakeApi() {
  type Events = Record<string, (event: { data: number }) => void>;
  class Player implements FakePlayer {
    videoId: string | null;
    start: number;
    state = -1;
    volume = 100;
    private time = 0;
    private element: HTMLElement;
    constructor(
      element: HTMLElement,
      private options: {
        videoId: string;
        playerVars: { autoplay: number; start: number };
        events: Events;
      },
    ) {
      this.videoId = options.videoId;
      this.start = options.playerVars.start;
      this.element = element;
      this.paint();
      window.fakePlayer = this;
      setTimeout(() => {
        options.events.onReady({ data: 0 });
        if (!options.playerVars.autoplay) return;
        if (window.fakeFailAll) this.fail(150);
        else if (window.fakeAutoplayBlocked)
          options.events.onAutoplayBlocked({ data: 0 });
        else this.play(this.start);
      }, 50);
    }
    private paint() {
      if (window.fakePlayerPaint)
        window.fakePlayerPaint(this.element, this.videoId);
      else this.element.textContent = "fake YouTube player";
    }
    private set(state: number) {
      this.state = state;
      setTimeout(() => this.options.events.onStateChange({ data: state }), 10);
    }
    private play(from: number) {
      // Far enough in for the position to be worth remembering.
      this.time = from + 42;
      this.set(1);
    }
    loadVideoById(o: { videoId: string; startSeconds: number }) {
      this.videoId = o.videoId;
      this.start = o.startSeconds;
      this.paint();
      if (window.fakeFailAll) setTimeout(() => this.fail(150), 10);
      else this.play(o.startSeconds);
    }
    cueVideoById(o: { videoId: string; startSeconds: number }) {
      this.videoId = o.videoId;
      this.start = o.startSeconds;
      this.paint();
      this.set(5);
    }
    playVideo() {
      window.fakeAutoplayBlocked = false;
      if (this.time === 0) this.time = this.start + 42;
      this.set(1);
    }
    pauseVideo() {
      this.set(2);
    }
    stopVideo() {
      this.videoId = null;
      this.paint();
      this.set(-1);
    }
    setVolume(volume: number) {
      this.volume = volume;
    }
    getCurrentTime() {
      return this.time;
    }
    getDuration() {
      return 200;
    }
    destroy() {}
    end() {
      this.set(2);
      this.set(0);
    }
    fail(code: number) {
      this.options.events.onError({ data: code });
    }
  }
  (window as { YT?: unknown }).YT = { Player };
  window.onYouTubeIframeAPIReady?.();
}

/** Keeps `context` off the real YouTube: a fake player script, and no thumbnails. */
export async function fakeYouTubeIn(context: BrowserContext): Promise<void> {
  await context.route("https://www.youtube.com/**", (route) =>
    route.request().url().endsWith("/iframe_api")
      ? route.fulfill({
          contentType: "text/javascript",
          body: `(${installFakeApi.toString()})()`,
        })
      : route.abort(),
  );
  await context.route("https://i.ytimg.com/**", (route) => route.abort());
}

/** The video the page's player has loaded, where it started, and YouTube's state number. */
export const playing = (page: Page) =>
  page.evaluate(() => ({
    id: window.fakePlayer?.videoId ?? null,
    start: window.fakePlayer?.start ?? 0,
    state: window.fakePlayer?.state ?? -1,
    volume: window.fakePlayer?.volume ?? 100,
  }));

/** Finishes the current song. */
export const endSong = (page: Page) =>
  page.evaluate(() => window.fakePlayer?.end());

/** Makes the current song fail with a YouTube error code. */
export const failSong = (page: Page, code: number) =>
  page.evaluate((c) => window.fakePlayer?.fail(c), code);
