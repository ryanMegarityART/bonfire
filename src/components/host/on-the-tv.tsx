"use client";

import { MonitorSmartphoneIcon, PlayIcon, TvIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/text-field";
import { StagePanel } from "./stage-panel";

/** In the player's place while a TV plays the music: this browser is the remote. */
export function OnTheTv({
  started,
  lost,
  waiting,
  isPhone,
  onStart,
  onPlayHere,
}: {
  started: boolean;
  /** The TV has not been heard from for a while. */
  lost: boolean;
  waiting: number;
  isPhone: boolean;
  onStart: () => Promise<string | null>;
  onPlayHere: () => Promise<string | null>;
}) {
  const [pending, setPending] = useState<"start" | "back" | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function run(
    which: "start" | "back",
    work: () => Promise<string | null>,
  ) {
    setPending(which);
    setError(await work());
    setPending(null);
  }
  return (
    <StagePanel
      aria-labelledby="on-tv-title"
      className="justify-items-start text-left"
    >
      <h2
        id="on-tv-title"
        className="flex items-center gap-3 text-2xl font-bold lg:flex-col lg:items-start lg:text-3xl 2xl:text-5xl"
      >
        <TvIcon
          aria-hidden
          className="size-7 shrink-0 text-secondary lg:size-10"
        />
        {lost ? "The TV isn’t answering" : "Playing on the TV"}
      </h2>
      <p
        role={lost ? "alert" : undefined}
        className="max-w-[44ch] text-muted-foreground lg:text-lg 2xl:text-2xl"
      >
        {lost
          ? "It may be switched off, asleep or off the Wi-Fi. Play the music here so the party carries on, or check the TV."
          : started
            ? "This is the remote. The TV shows the code for guests to join."
            : waiting
              ? `The TV is ready. ${waiting === 1 ? "1 song is" : `${waiting} songs are`} waiting; the top one plays first.`
              : "The TV is ready and shows the code for guests to join."}
      </p>
      <div className="flex flex-wrap gap-3">
        {started || lost ? null : (
          <Button
            variant="primary"
            size="lg"
            pending={pending === "start"}
            onClick={() => run("start", onStart)}
          >
            {pending === "start" ? null : <PlayIcon aria-hidden />}
            Start the music
          </Button>
        )}
        <Button
          size="lg"
          variant={lost ? "primary" : undefined}
          pending={pending === "back"}
          onClick={() => run("back", onPlayHere)}
        >
          {pending === "back" ? null : <MonitorSmartphoneIcon aria-hidden />}
          {isPhone ? "Play on this phone instead" : "Play here instead"}
        </Button>
      </div>
      <FormError message={error} />
    </StagePanel>
  );
}
