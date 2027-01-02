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
import type { TvCode } from "@/lib/screen-code";
import { HostView } from "./host-view";
import { useIsPhone, usePauseWhileAway } from "./use-away";
import { usePlayback } from "./use-playback";
import { usePlayerClaim } from "./use-player-claim";
import { useWakeLock } from "./use-wake-lock";

/**
 * /host/:code: the host's screen. It plays the music, or, once the host has moved it to a TV, it is the
 * remote. Reloading it carries on where the party was.
 */
export function HostScreen({ code }: { code: string }) {
  const { view, error, offline, send, add, link } = useRoom(code, {
    whileHidden: true,
  });
  const isHost = view?.isHost ?? false;
  // While a TV plays, this is the remote, even when this browser is that TV too (a /tv tab beside it).
  const plays = isHost && Boolean(view?.isPlayer) && !view?.onScreen;
  const { attach, status, tapToPlay, position } = usePlayback(
    code,
    plays ? view : null,
    send,
  );
  const isPhone = useIsPhone();
  useWakeLock(plays);

  const { here, takeOver } = usePlayerClaim(
    code,
    plays && Boolean(view?.started),
  );
  const [ended, setEnded] = useState(false);

  usePauseWhileAway(
    code,
    isPhone && plays && here === true,
    Boolean(view?.current && !view.paused),
    useCallback(async () => {
      // Only a pause made by leaving the page is undone: one the host chose meanwhile stays.
      const now = await roomApi
        .command(code, { type: "pause", paused: false, reason: "away" })
        .catch(() => null);
      if (now && !now.paused) tapToPlay();
    }, [code, tapToPlay]),
  );

  const gone = ended || error !== null;
  useEffect(() => {
    if (gone) rememberParty(null);
    else if (isHost) rememberParty({ code, isHost: true });
  }, [code, isHost, gone]);

  const search = useCallback(
    (query: string) => roomApi.search(code, query),
    [code],
  );

  /** Moves the music to a TV, telling the server first where the song is so the TV carries on there. */
  const linkScreen = useCallback(
    async (tv: TvCode) => {
      const at = position();
      if (at)
        await roomApi.player(code, { type: "position", ...at }).catch(() => {});
      return link(tv);
    },
    [code, link, position],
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
      isPhone={isPhone}
      status={plays && here ? status : { kind: "idle" }}
      player={
        view.started && plays ? (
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
      onTakeOver={plays && view.started && here === false ? takeOver : null}
      onLink={linkScreen}
      onPlayHere={() => send({ type: "play-here" })}
      onEnd={async () => {
        const problem = await send({ type: "end" });
        if (!problem) setEnded(true);
        return problem;
      }}
    />
  );
}
