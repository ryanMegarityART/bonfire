import type { Player, PlayerFactory } from "./player";

/* The parts of the YouTube IFrame Player API used here: https://developers.google.com/youtube/iframe_api_reference */

interface YouTubePlayer {
  loadVideoById(options: { videoId: string; startSeconds: number }): void;
  cueVideoById(options: { videoId: string; startSeconds: number }): void;
  playVideo(): void;
  pauseVideo(): void;
  stopVideo(): void;
  setVolume(level: number): void;
  getCurrentTime(): number;
  getDuration(): number;
  destroy(): void;
}

interface YouTubeApi {
  Player: new (
    element: HTMLElement,
    options: {
      width: string;
      height: string;
      videoId: string;
      playerVars: Record<string, string | number>;
      events: {
        onReady: () => void;
        onStateChange: (event: { data: number }) => void;
        onError: (event: { data: number }) => void;
        onAutoplayBlocked: () => void;
      };
    },
  ) => YouTubePlayer;
}

declare global {
  interface Window {
    YT?: Partial<YouTubeApi>;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const API_URL = "https://www.youtube.com/iframe_api";
const STATE = { ended: 0, playing: 1, paused: 2 } as const;
/** YouTube refuses the page itself (it sends no referrer), so every song would fail. */
const ERROR_NO_REFERRER = 153;

let loading: Promise<YouTubeApi> | undefined;

/** Loads YouTube's player script once; a failed load is forgotten so it can be tried again. */
export function loadYouTubeApi(): Promise<YouTubeApi> {
  loading ??= new Promise<YouTubeApi>((resolve, reject) => {
    if (window.YT?.Player) return resolve(window.YT as YouTubeApi);
    window.onYouTubeIframeAPIReady = () => resolve(window.YT as YouTubeApi);
    const script = document.createElement("script");
    script.src = API_URL;
    script.onerror = () => {
      script.remove();
      loading = undefined;
      reject(new Error(`could not load ${API_URL}`));
    };
    // appendChild, not append: the TV page runs this on browsers from before append existed.
    document.head.appendChild(script);
  });
  return loading;
}

/** What to show, from where, and whether to play it. */
interface Showing {
  id: string;
  start: number;
  autoplay: boolean;
}

const RETRY_MS = 5_000;

/** Removes every child, the old way: TV browsers from before `replaceChildren` run this too. */
function empty(element: HTMLElement): void {
  while (element.firstChild) element.removeChild(element.firstChild);
}

/**
 * The official, visible YouTube player inside `container`, with YouTube's own controls. The embed is
 * made with the first song and then reused, because a player that has made sound may keep doing so.
 * YouTube's terms: never hide or cover it, never shrink it below 200x200, never touch its adverts.
 */
export function youTubePlayerIn(container: HTMLElement): PlayerFactory {
  return (events): Player => {
    let player: YouTubePlayer | null = null;
    let ready = false;
    let creating = false;
    let destroyed = false;
    // What was asked for last, applied when the embed is ready.
    let wanted: Showing | null = null;
    let made: Showing | null = null;
    let volume: number | null = null;

    const show = () => {
      if (!player || !ready) return;
      if (!wanted) return player.stopVideo();
      const options = { videoId: wanted.id, startSeconds: wanted.start };
      if (wanted.autoplay) player.loadVideoById(options);
      else player.cueVideoById(options);
    };

    async function create(): Promise<void> {
      creating = true;
      let api: YouTubeApi;
      try {
        api = await loadYouTubeApi();
      } catch {
        creating = false;
        if (destroyed) return;
        events.broken(
          "Can't reach YouTube. Check this device's internet; it keeps trying.",
        );
        setTimeout(() => {
          if (!destroyed && !creating && wanted) void create();
        }, RETRY_MS);
        return;
      }
      if (destroyed || !wanted) {
        creating = false;
        return;
      }
      // YouTube replaces the element it is given, so give it one React does not own.
      const element = document.createElement("div");
      empty(container);
      container.appendChild(element);
      made = wanted;
      player = new api.Player(element, {
        width: "100%",
        height: "100%",
        videoId: wanted.id,
        // YouTube's own full-screen button stays (no `fs: 0`): on an iPhone, its full-screen player is
        // where Apple offers AirPlay and picture in picture, when there is anything to offer.
        playerVars: {
          autoplay: wanted.autoplay ? 1 : 0,
          start: wanted.start,
          playsinline: 1,
          rel: 0,
          origin: window.location.origin,
        },
        events: {
          onReady: () => {
            ready = true;
            if (volume !== null) player?.setVolume(volume);
            // Something else was asked for while the embed was loading.
            if (wanted !== made) show();
          },
          onStateChange: ({ data }) => {
            if (data === STATE.playing) events.playing();
            else if (data === STATE.paused) events.paused();
            else if (data === STATE.ended) events.ended();
          },
          onError: ({ data }) => {
            if (data === ERROR_NO_REFERRER)
              events.broken(
                "YouTube refused to play on this page (error 153). Reload it without any privacy extension that hides the site address.",
              );
            else events.unplayable();
          },
          onAutoplayBlocked: () => events.blocked(),
        },
      });
    }

    return {
      load(id, start, autoplay) {
        wanted = { id, start, autoplay };
        if (player) show();
        else if (!creating) void create();
      },
      play() {
        if (player && ready) player.playVideo();
        else if (wanted) wanted = { ...wanted, autoplay: true };
      },
      pause() {
        if (player && ready) player.pauseVideo();
        else if (wanted) wanted = { ...wanted, autoplay: false };
      },
      stop() {
        wanted = null;
        show();
      },
      setVolume(level) {
        volume = level;
        if (player && ready) player.setVolume(level);
      },
      position() {
        if (!player || !ready) return null;
        return {
          seconds: player.getCurrentTime(),
          duration: player.getDuration(),
        };
      },
      destroy() {
        destroyed = true;
        player?.destroy();
        empty(container);
      },
    };
  };
}
