import { PlayIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

/** In the player's place when another tab of this browser is playing the party's music. */
export function PlayerElsewhere({ onTakeOver }: { onTakeOver: () => void }) {
  return (
    <section className="grid aspect-video min-h-72 w-full content-center justify-items-center gap-4 rounded-xl border border-border bg-surface p-6 text-center">
      <h2 className="text-2xl font-bold 2xl:text-4xl">
        Playing in another tab
      </h2>
      <p className="max-w-[44ch] text-lg text-muted-foreground 2xl:text-2xl">
        This party is open twice in this browser, and only one tab plays the
        music. Pause and Skip are there too.
      </p>
      <Button variant="primary" size="lg" onClick={onTakeOver}>
        <PlayIcon aria-hidden />
        Play it here
      </Button>
    </section>
  );
}
