"use client";

import { useCallback, useEffect, useState } from "react";
import {
  LoadingScreen,
  MessageScreen,
  PartyOver,
} from "@/components/room/message-screen";
import { useRoom } from "@/components/room/use-room";
import { roomApi } from "@/lib/api";
import { rememberParty } from "@/lib/last-party";
import { HostView } from "./host-view";
import { PlayerElsewhere } from "./player-elsewhere";
import { usePlayback } from "./use-playback";
import { usePlayerClaim } from "./use-player-claim";
import { useWakeLock } from "./use-wake-lock";

/** /host/:code: the screen that plays the music. Reloading it carries on where the party was. */
export function HostScreen({ code }: { code: string }) {
  const { view, error, offline, send, add } = useRoom(code, {
    whileHidden: true,
  });
  const isHost = view?.isHost ?? false;
  const { attach, status, tapToPlay } = usePlayback(
    code,
    isHost ? view : null,
    send,
  );
  useWakeLock(isHost);

  const { here, takeOver } = usePlayerClaim(
    code,
    isHost && Boolean(view?.started),
  );
  const [ended, setEnded] = useState(false);

  const gone = ended || error !== null;
  useEffect(() => {
    if (gone) rememberParty(null);
    else if (isHost) rememberParty({ code, isHost: true });
  }, [code, isHost, gone]);

  const search = useCallback(
    (query: string) => roomApi.search(code, query),
    [code],
  );

  // Ended here or in another tab, or it had been left alone for too long.
  if (ended || (error && view)) return <PartyOver />;
  if (error)
    return (
      <MessageScreen title="No party here">
        <p className="text-lg text-muted-foreground">{error.message}</p>
      </MessageScreen>
    );
  if (!view) return <LoadingScreen offline={offline} />;
  if (!view.isHost)
    return (
      <MessageScreen
        title="This is the host's screen"
        link={{ href: `/room/${code}`, label: "Join as a guest" }}
      >
        <p className="text-lg text-muted-foreground">
          Only the browser that started party {code} can run it.
        </p>
      </MessageScreen>
    );

  return (
    <HostView
      view={view}
      offline={offline}
      status={here ? status : { kind: "idle" }}
      player={
        view.started && here === false ? (
          <PlayerElsewhere onTakeOver={takeOver} />
        ) : view.started ? (
          // YouTube's minimum is 200x200, which 16:9 would miss on a narrow phone.
          <div
            // Empty until it is known that no other tab is playing.
            ref={here ? attach : undefined}
            data-testid="player"
            className="aspect-video min-h-52 w-full overflow-hidden rounded-xl bg-black"
          />
        ) : null
      }
      send={send}
      add={add}
      search={search}
      onStart={() => send({ type: "start" })}
      onTapToPlay={tapToPlay}
      onEnd={async () => {
        const problem = await send({ type: "end" });
        if (!problem) setEnded(true);
        return problem;
      }}
    />
  );
}
