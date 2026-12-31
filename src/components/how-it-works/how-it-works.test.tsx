// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HOW_IT_WORKS_STEPS } from "@/lib/how-it-works";

/** Answers media queries as a screen with these settings would. */
function screenLike({
  portrait = false,
  reduceMotion = false,
}: {
  portrait?: boolean;
  reduceMotion?: boolean;
}) {
  window.matchMedia = ((query: string) => ({
    matches:
      (query.includes("portrait") && portrait) ||
      (query.includes("reduced-motion") && reduceMotion),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
}

beforeEach(() => {
  localStorage.clear();
  vi.resetModules();
  // jsdom has no media playback.
  HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve());
});
afterEach(() => vi.restoreAllMocks());

describe("HowItWorksVideo", () => {
  it("plays muted once opened, wide on a wide screen, with its captions as text", async () => {
    screenLike({});
    const { HowItWorksVideo } = await import("./how-it-works-dialog");
    const { container } = render(<HowItWorksVideo />);
    const video = container.querySelector("video")!;
    expect(video.muted).toBe(true);
    expect(video.autoplay).toBe(true);
    expect(video.controls).toBe(true);
    expect(
      [...video.querySelectorAll("source")].map((s) => s.getAttribute("src")),
    ).toEqual([
      "/video/how-it-works-wide.webm",
      "/video/how-it-works-wide.mp4",
    ]);
    expect(video.getAttribute("poster")).toBe("/video/how-it-works-wide.jpg");
    expect(video.querySelector("track")).toHaveAttribute(
      "src",
      "/video/how-it-works.vtt",
    );
    const steps = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(steps).toEqual([...HOW_IT_WORKS_STEPS]);
    expect(video).toHaveAttribute("aria-describedby", "how-it-works-steps");
  });

  it("with reduced motion, waits on its poster for Play and loads nothing before", async () => {
    screenLike({ portrait: true, reduceMotion: true });
    const { HowItWorksVideo } = await import("./how-it-works-dialog");
    const { container } = render(<HowItWorksVideo />);
    const video = container.querySelector("video")!;
    expect(video.autoplay).toBe(false);
    expect(video.getAttribute("preload")).toBe("none");
    expect(video.getAttribute("poster")).toBe("/video/how-it-works-tall.jpg");
    fireEvent.click(screen.getByRole("button", { name: "Play the video" }));
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Play the video" })).toBeNull();
    expect(video.controls).toBe(true);
  });
});

describe("HowItWorksButton", () => {
  it("adds no video to the page until it is pressed", async () => {
    screenLike({});
    const { HowItWorksButton } = await import("./how-it-works");
    const { container } = render(<HowItWorksButton />);
    expect(container.querySelector("video")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "See how it works" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(document.querySelector("video")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(document.querySelector("video")).toBeNull());
  });
});

describe("HowItWorksOffer", () => {
  it("is offered once, to a browser that has not been offered it, and skips with one press", async () => {
    screenLike({});
    const { HowItWorksOffer } = await import("./how-it-works");
    const first = render(<HowItWorksOffer />);
    expect(
      screen.getByText(/New to Bonfire\? A 26-second video/),
    ).toBeInTheDocument();
    expect(localStorage.getItem("bonfire:how-it-works-offered")).toBe("1");
    fireEvent.click(screen.getByRole("button", { name: "No thanks" }));
    expect(screen.queryByText(/New to Bonfire/)).toBeNull();
    first.unmount();

    // The next page load does not offer it again.
    vi.resetModules();
    const again = await import("./how-it-works");
    render(<again.HowItWorksOffer />);
    expect(screen.queryByText(/New to Bonfire/)).toBeNull();
  });

  it("on a phone is one row that opens the video where it is told to", async () => {
    screenLike({ portrait: true });
    const { HowItWorksOffer } = await import("./how-it-works");
    const onWatch = vi.fn();
    render(<HowItWorksOffer onWatch={onWatch} />);
    fireEvent.click(screen.getByRole("button", { name: /See how it works/ }));
    expect(onWatch).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText(/New here/)).toBeNull();
  });

  it("opens the video from the offer", async () => {
    screenLike({});
    const { HowItWorksOffer } = await import("./how-it-works");
    render(<HowItWorksOffer />);
    fireEvent.click(screen.getByRole("button", { name: "Watch it" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });
});
