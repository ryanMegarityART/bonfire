import { FIRE_HEIGHT_VH } from "./fire-markup";

/** When the frames are looked at: once the song has settled, then now and again. */
const FIRST_CHECK_MS = 8_000;
const CHECK_AGAIN_MS = 60_000;
/** After one bad look the next comes soon: two in a row end the moving fire. */
const CONFIRM_CHECK_MS = 5_000;
const FRAMES_PER_CHECK = 90;
/** The share of frames that may go missing. */
const MISSED_ALLOWED = 0.1;
/** Frames this far apart on average are too few on any TV, however evenly they come. */
const TOO_SLOW_MS = 40;

/**
 * Whether `gaps` (ms between frames) show a browser that cannot keep up. Measured against the TV's own pace,
 * taken from its quicker frames, so a TV that draws a steady 30 or 50 a second passes. The video loses frames
 * well before single gaps get long: with a browser held to 40% of a processor core it lost one in five while
 * only one gap in forty was over 50 ms.
 */
export function dropsFrames(gaps: readonly number[]): boolean {
  if (gaps.length === 0) return false;
  const pace = gaps.slice().sort((a, b) => a - b)[Math.floor(gaps.length / 4)];
  let total = 0;
  for (const gap of gaps) total += gap;
  const average = total / gaps.length;
  return average > TOO_SLOW_MS || pace / average < 1 - MISSED_ALLOWED;
}

/** Whether the strip along the bottom of a screen `screenHeight` tall is clear of content ending at `bottom`. */
export function hasRoom(bottom: number, screenHeight: number): boolean {
  return bottom <= screenHeight * (1 - FIRE_HEIGHT_VH / 100);
}

/** The fire of the playing screen (its HTML and CSS are in ./fire-markup.ts). */
export interface Fire {
  /** Burns for the song `playing`, or rests as embers with null. Lifts for a moment when a song starts. */
  tend(playing: string | null): void;
  /**
   * Lights the parts that have room under the content and puts out the others. Reads the layout, so call it
   * when something on the screen has changed, not on every frame.
   */
  fit(): void;
}

/** Bottom edge of the lowest of `elements` that shows anything. */
function lowest(elements: readonly HTMLElement[]): number {
  let bottom = 0;
  for (const element of elements)
    if (element.firstChild)
      bottom = Math.max(bottom, element.getBoundingClientRect().bottom);
  return bottom;
}

/**
 * Takes charge of the fire in the page. `stage` and `side` are the elements whose content it must stay clear
 * of, in the player's column and the queue's. While it burns it watches the frame rate now and then, and
 * turns into a still glow for good on a TV that cannot keep up: the video matters more.
 */
export function tendFire(
  stage: readonly HTMLElement[],
  side: readonly HTMLElement[],
): Fire {
  const element = (id: string) => document.getElementById(id) as HTMLElement;
  const fire = element("fire");
  const underStage = element("fire-stage");
  const underSide = element("fire-side");
  let song: string | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let badLooks = 0;

  const moves = () =>
    song !== null &&
    underStage.classList.contains("lit") &&
    !fire.classList.contains("still");

  const checkIn = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(look, ms);
  };

  /** Times some frames, then decides whether the fire may go on moving. */
  function look(): void {
    const gaps: number[] = [];
    let last: number | null = null;
    const frame = (now: number) => {
      // Out of sight or put out meanwhile: these frames say nothing about the fire.
      if (document.hidden || !moves()) return checkIn(CHECK_AGAIN_MS);
      if (last !== null) gaps.push(now - last);
      last = now;
      if (gaps.length < FRAMES_PER_CHECK) {
        requestAnimationFrame(frame);
        return;
      }
      badLooks = dropsFrames(gaps) ? badLooks + 1 : 0;
      if (badLooks >= 2) fire.classList.add("still");
      else checkIn(badLooks ? CONFIRM_CHECK_MS : CHECK_AGAIN_MS);
    };
    requestAnimationFrame(frame);
  }

  fire.addEventListener("animationend", (event) => {
    if (event.animationName === "lift") fire.classList.remove("lift");
  });

  return {
    tend(playing) {
      if (playing === song) return;
      const isNewSong = playing !== null;
      song = playing;
      fire.classList.toggle("burning", isNewSong);
      if (isNewSong) {
        fire.classList.add("lift");
        if (!fire.classList.contains("still")) checkIn(FIRST_CHECK_MS);
      } else clearTimeout(timer);
    },
    fit() {
      const height = window.innerHeight;
      const stageClear = hasRoom(lowest(stage), height);
      underStage.classList.toggle("lit", stageClear);
      // The two overlap, so the queue's part never burns alone.
      underSide.classList.toggle(
        "lit",
        stageClear && hasRoom(lowest(side), height),
      );
    },
  };
}
