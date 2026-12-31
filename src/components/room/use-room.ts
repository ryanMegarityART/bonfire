"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { roomApi, RoomApiError } from "@/lib/api";
import type { ClientCommand, RoomView } from "@/server/service";

/** How often to ask for changes. */
export const POLL_MS = 2_500;

/** The party as this browser sees it, kept fresh by polling. */
export interface RoomState {
  view: RoomView | null;
  /** The server says there is no such party (any more). Never set for a fault that may pass. */
  error: RoomApiError | null;
  /** The connection or the server is failing; the last view stays on screen. */
  offline: boolean;
  /** These resolve to a message for the person, or null when it worked. */
  send(command: ClientCommand): Promise<string | null>;
  join(name: string): Promise<string | null>;
  add(link: string): Promise<string | null>;
  /** Host only: moves the music to the TV showing `screenCode`. */
  link(screenCode: string): Promise<string | null>;
}

/**
 * Follows party `code`. One poll at a time; older answers never replace newer ones. A hidden page stops
 * polling and catches up when it is looked at again, unless `whileHidden` (the host screen).
 */
export function useRoom(
  code: string,
  { whileHidden = false }: { whileHidden?: boolean } = {},
): RoomState {
  const [view, setView] = useState<RoomView | null>(null);
  const [error, setError] = useState<RoomApiError | null>(null);
  const [offline, setOffline] = useState(false);
  const latest = useRef<RoomView | null>(null);

  const accept = useCallback((next: RoomView | null) => {
    setError(null);
    setOffline(false);
    if (!next || (latest.current && next.version < latest.current.version))
      return;
    latest.current = next;
    setView(next);
  }, []);

  useEffect(() => {
    let stopped = false;
    let polling = false;
    let gone = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function poll() {
      if (polling || stopped || gone) return;
      clearTimeout(timer);
      if (document.hidden && !whileHidden && latest.current) return;
      polling = true;
      try {
        const { view: next, screenLost } = await roomApi.poll(
          code,
          latest.current?.version,
        );
        if (stopped) return;
        accept(next);
        // The TV can go quiet, or come back, while nothing else changes.
        const shown = latest.current;
        if (
          !next &&
          shown &&
          screenLost !== null &&
          shown.screenLost !== screenLost
        ) {
          latest.current = { ...shown, screenLost };
          setView(latest.current);
        }
      } catch (e) {
        if (stopped) return;
        // Only the party API's own 404 is final. Everything else may pass, so keep asking.
        if (
          e instanceof RoomApiError &&
          e.status === 404 &&
          e.code === "no-room"
        ) {
          gone = true;
          setError(e);
        } else setOffline(true);
      } finally {
        polling = false;
        if (!stopped && !gone) timer = setTimeout(poll, POLL_MS);
      }
    }

    void poll();
    document.addEventListener("visibilitychange", poll);
    window.addEventListener("online", poll);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", poll);
      window.removeEventListener("online", poll);
    };
  }, [code, whileHidden, accept]);

  const run = useCallback(
    async (work: () => Promise<RoomView | null>) => {
      try {
        accept(await work());
        return null;
      } catch (e) {
        return e instanceof RoomApiError
          ? e.message
          : "Something went wrong. Try again.";
      }
    },
    [accept],
  );

  return {
    view,
    error,
    offline,
    send: useCallback(
      (command) => run(() => roomApi.command(code, command)),
      [run, code],
    ),
    join: useCallback(
      (name) => run(() => roomApi.join(code, name)),
      [run, code],
    ),
    add: useCallback((link) => run(() => roomApi.add(code, link)), [run, code]),
    link: useCallback(
      (screenCode) => run(() => roomApi.link(code, screenCode)),
      [run, code],
    ),
  };
}
