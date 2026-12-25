"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { PlaybackController, type PlaybackStatus } from "@/player/playback";
import { storedPositions } from "@/player/position";
import { loadYouTubeApi, youTubePlayerIn } from "@/player/youtube-player";
import type { ClientCommand, RoomView } from "@/server/service";

/**
 * Runs the player for the host screen: give `attach` as the ref of the element it should live in, and it follows
 * `view` from then on.
 */
export function usePlayback(
  code: string,
  view: RoomView | null,
  send: (command: ClientCommand) => Promise<string | null>,
): {
  attach: (element: HTMLElement | null) => void;
  status: PlaybackStatus;
  /** Call from a tap when the browser would not start the sound. */
  tapToPlay: () => void;
} {
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const [status, setStatus] = useState<PlaybackStatus>({ kind: "idle" });
  const controller = useRef<PlaybackController | null>(null);

  // Fetched ahead, so the first song starts soon after the tap that allows sound. A failure here is
  // reported when a song needs the player.
  useEffect(() => {
    loadYouTubeApi().catch(() => {});
  }, []);

  useEffect(() => {
    if (!container) return;
    const playback = new PlaybackController({
      createPlayer: youTubePlayerIn(container),
      positions: storedPositions(code),
      advance: async (itemId, reason) =>
        (await send({ type: "advance", itemId, reason })) === null,
      setPaused: (paused) => void send({ type: "pause", paused }),
      onStatus: setStatus,
    });
    controller.current = playback;
    return () => {
      controller.current = null;
      playback.destroy();
    };
  }, [container, code, send]);

  // After the effect above, so a new controller gets the current view at once.
  useEffect(() => {
    if (view) controller.current?.sync(view);
  }, [view, container, code, send]);

  return {
    attach: setContainer,
    status,
    tapToPlay: useCallback(() => controller.current?.resume(), []),
  };
}
