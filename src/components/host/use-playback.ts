"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { PlaybackController, type PlaybackStatus } from "@/player/playback";
import { sharedPositions, storedPositions } from "@/player/position";
import { roomApi } from "@/lib/api";
import { loadYouTubeApi, youTubePlayerIn } from "@/player/youtube-player";
import type { ClientCommand, RoomView } from "@/server/service";

/**
 * Runs the player for the host screen: give `attach` as the ref of the element it should live in, and it follows
 * `view` from then on. Pass `view` only while this browser is the party's player. Its position is sent to
 * the server now and then, so music moved to a TV carries on from the same place.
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
  /** Where the current song is, to hand over; null when nothing has been heard. */
  position: () => { itemId: string; seconds: number; duration: number } | null;
} {
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const [status, setStatus] = useState<PlaybackStatus>({ kind: "idle" });
  const controller = useRef<PlaybackController | null>(null);
  const latest = useRef<RoomView | null>(view);
  useEffect(() => {
    latest.current = view;
  }, [view]);

  // Fetched ahead, so the first song starts soon after the tap that allows sound. A failure here is
  // reported when a song needs the player.
  useEffect(() => {
    loadYouTubeApi().catch(() => {});
  }, []);

  useEffect(() => {
    if (!container) return;
    const playback = new PlaybackController({
      createPlayer: youTubePlayerIn(container),
      positions: sharedPositions(
        storedPositions(code),
        () => latest.current?.position ?? null,
        (itemId, seconds, duration) =>
          void roomApi
            .player(code, { type: "position", itemId, seconds, duration })
            .catch(() => {}),
      ),
      advance: async (itemId, reason) =>
        (await send({ type: "advance", itemId, reason })) === null,
      setPaused: (paused, reason) =>
        void send({
          type: "pause",
          paused,
          // A pause reported while the page is out of sight is the phone leaving it, not the host's choice.
          ...(reason
            ? { reason }
            : paused && document.hidden
              ? { reason: "away" as const }
              : {}),
        }),
      onStatus: setStatus,
    });
    controller.current = playback;
    return () => {
      controller.current = null;
      playback.destroy();
    };
  }, [container, code, send]);

  // After the effect above, so a new controller gets the current view at once.
  // The volume buttons are for TVs; here the device's own buttons and YouTube's slider rule.
  useEffect(() => {
    if (view) controller.current?.sync({ ...view, volume: undefined });
  }, [view, container, code, send]);

  return {
    attach: setContainer,
    status,
    tapToPlay: useCallback(() => controller.current?.resume(), []),
    position: useCallback(() => controller.current?.position() ?? null, []),
  };
}
