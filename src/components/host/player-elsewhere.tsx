import { PlayIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { STAGE_BUTTON, StagePanel } from "./stage-panel";

/** In the player's place when another tab of this browser is playing the party's music. */
export function PlayerElsewhere({ onTakeOver }: { onTakeOver: () => void }) {
  return (
    <StagePanel>
      <h2 className="text-2xl font-bold 2xl:text-4xl">
        Playing in another tab
      </h2>
      <p className="max-w-[44ch] text-muted-foreground lg:text-lg 2xl:text-2xl">
        This party is open twice in this browser, and only one tab plays the
        music. Pause and Skip are there too.
      </p>
      <Button
        variant="primary"
        size="lg"
        className={STAGE_BUTTON}
        onClick={onTakeOver}
      >
        <PlayIcon aria-hidden />
        Play it here
      </Button>
    </StagePanel>
  );
}
