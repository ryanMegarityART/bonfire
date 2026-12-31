"use client";

import { PlayIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/text-field";
import { cn } from "@/lib/utils";
import { STAGE_BUTTON, StagePanel } from "./stage-panel";

/** Before the music: what waits, and the button that starts it. */
export function StartPanel({
  waiting,
  onStart,
}: {
  waiting: number;
  onStart: () => Promise<string | null>;
}) {
  return (
    <StagePanel>
      <h1 className="text-2xl font-bold lg:text-3xl 2xl:text-5xl">
        Ready when you are
      </h1>
      <p className="max-w-[44ch] text-muted-foreground lg:text-lg 2xl:text-2xl">
        {waiting
          ? `${waiting === 1 ? "1 song is" : `${waiting} songs are`} waiting. The top one plays first.`
          : "Let people scan the code and add songs, or start now and the first song plays when it arrives."}
      </p>
      <StartMusic onStart={onStart} />
    </StagePanel>
  );
}

/** "Start the music", with what a Premium subscriber wants to know first. */
export function StartMusic({
  onStart,
  variant = "primary",
  className,
}: {
  onStart: () => Promise<string | null>;
  /** "outline" while something else, such as inviting people, comes first. */
  variant?: "primary" | "outline";
  className?: string;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <Button
        variant={variant}
        size="lg"
        pending={pending}
        className={cn(STAGE_BUTTON, className)}
        onClick={async () => {
          setPending(true);
          setError(await onStart());
          setPending(false);
        }}
      >
        {pending ? null : <PlayIcon aria-hidden />}
        Start the music
      </Button>
      <FormError message={error} />
      <p className="text-center text-sm text-muted-foreground 2xl:text-base">
        Have YouTube Premium? Sign in to YouTube in this browser first.
      </p>
    </>
  );
}
