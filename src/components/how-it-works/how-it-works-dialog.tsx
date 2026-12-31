"use client";

import { Dialog } from "@base-ui/react/dialog";
import { PlayIcon, XIcon } from "lucide-react";
import { useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import {
  HOW_IT_WORKS_STEPS,
  howItWorksFiles,
  shapeFor,
} from "@/lib/how-it-works";

/** A media query's answer that follows the screen as it changes. */
function useMedia(query: string, serverValue = false): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    () => matchMedia(query).matches,
    () => serverValue,
  );
}

/**
 * The how-to video, upright on an upright screen and wide otherwise. It is silent and muted, so it may
 * start once opened; with reduced motion it waits on its poster for a press of Play. Its captions are
 * also listed as text under it.
 */
export function HowItWorksVideo() {
  const shape = shapeFor(useMedia("(orientation: portrait)"));
  const reduceMotion = useMedia("(prefers-reduced-motion: reduce)", true);
  const files = howItWorksFiles(shape);
  const video = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(!reduceMotion);

  return (
    <div className="grid min-h-0 gap-4">
      <div className="relative mx-auto min-h-0">
        <video
          // A new shape is a new video.
          key={shape}
          ref={video}
          className={
            shape === "tall"
              ? "max-h-[68dvh] w-auto rounded-lg bg-black"
              : "max-h-[68dvh] w-full rounded-lg bg-black"
          }
          width={shape === "tall" ? 1080 : 1920}
          height={shape === "tall" ? 1920 : 1080}
          poster={files.poster}
          muted
          playsInline
          controls={started}
          autoPlay={!reduceMotion}
          loop={!reduceMotion}
          preload={reduceMotion ? "none" : "auto"}
          aria-describedby="how-it-works-steps"
          onPlay={() => setStarted(true)}
        >
          <source src={files.webm} type='video/webm; codecs="vp9"' />
          <source src={files.mp4} type="video/mp4" />
          <track
            kind="captions"
            src={files.captions}
            srcLang="en"
            label="English"
          />
        </video>
        {started ? null : (
          <button
            type="button"
            className="absolute inset-0 grid place-items-center rounded-lg bg-black/30 outline-none focus-visible:ring-3 focus-visible:ring-ring/60"
            onClick={() => {
              setStarted(true);
              void video.current?.play();
            }}
          >
            <span className="grid size-20 place-items-center rounded-full bg-primary text-primary-foreground shadow-lg">
              <PlayIcon aria-hidden className="size-9 translate-x-0.5" />
            </span>
            <span className="sr-only">Play the video</span>
          </button>
        )}
      </div>
      <ol
        id="how-it-works-steps"
        className="mx-auto grid max-w-3xl list-inside list-decimal gap-x-8 gap-y-1 text-muted-foreground sm:grid-cols-2"
      >
        {HOW_IT_WORKS_STEPS.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </div>
  );
}

/** The video in a dialog; closing it stops the video. */
export function HowItWorksDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog.Root open onOpenChange={(open) => (open ? null : onClose())}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-background/95" />
        <Dialog.Popup className="safe-x safe-top safe-bottom fixed inset-0 z-50 mx-auto grid max-w-6xl content-center gap-4 p-4 outline-none">
          <div className="flex items-center justify-between gap-4">
            <Dialog.Title className="text-xl font-bold">
              How Bonfire works
            </Dialog.Title>
            <Dialog.Close
              render={
                <Button variant="ghost" size="icon" aria-label="Close">
                  <XIcon aria-hidden />
                </Button>
              }
            />
          </div>
          <HowItWorksVideo />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
