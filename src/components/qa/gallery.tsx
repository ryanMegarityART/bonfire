"use client";

import { HostView } from "@/components/host/host-view";
import { PlayerElsewhere } from "@/components/host/player-elsewhere";
import { GuestView } from "@/components/room/guest-view";
import { JoinForm } from "@/components/room/join-form";
import { FIXTURES } from "./fixtures";

const nothing = async () => null;
const noTracks = async () => [];

/** Renders one made-up party with the real components; every action does nothing. */
export function Gallery({ screen }: { screen: string }) {
  const fixture = FIXTURES[screen];
  if (!fixture)
    return (
      <p className="p-6">
        Unknown screen. Try one of: {Object.keys(FIXTURES).join(", ")}
      </p>
    );
  const { view } = fixture;
  if (fixture.screen === "join")
    return <JoinForm code={view.code} join={nothing} />;
  if (fixture.screen === "guest")
    return (
      <GuestView
        view={view}
        offline={false}
        send={nothing}
        add={nothing}
        search={noTracks}
      />
    );
  return (
    <HostView
      view={view}
      offline={false}
      status={{ kind: view.current ? "playing" : "idle" }}
      player={
        fixture.playingElsewhere ? (
          <PlayerElsewhere onTakeOver={() => {}} />
        ) : view.started ? (
          <div className="grid aspect-video min-h-52 w-full place-items-center rounded-xl bg-black text-muted-foreground">
            The YouTube player sits here
          </div>
        ) : null
      }
      send={nothing}
      add={nothing}
      search={noTracks}
      onStart={nothing}
      onTapToPlay={() => {}}
      onEnd={nothing}
    />
  );
}
