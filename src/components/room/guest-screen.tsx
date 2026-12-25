"use client";

import { useCallback, useEffect } from "react";
import { roomApi } from "@/lib/api";
import { rememberParty } from "@/lib/last-party";
import { GuestView } from "./guest-view";
import { JoinForm } from "./join-form";
import { LoadingScreen, MessageScreen } from "./message-screen";
import { useRoom } from "./use-room";

/** /room/:code on a guest's phone: joining, then the party. */
export function GuestScreen({ code }: { code: string }) {
  const { view, error, offline, send, join, add } = useRoom(code);
  const joined = Boolean(view?.you);
  const isHost = view?.isHost ?? false;
  const gone = error !== null;

  useEffect(() => {
    if (gone) rememberParty(null);
    else if (joined) rememberParty({ code, isHost });
  }, [code, joined, isHost, gone]);

  const search = useCallback(
    (query: string) => roomApi.search(code, query),
    [code],
  );

  if (error)
    return (
      <MessageScreen title="No party here">
        <p className="text-lg text-muted-foreground">{error.message}</p>
      </MessageScreen>
    );
  if (!view) return <LoadingScreen offline={offline} />;
  if (!view.you) return <JoinForm code={code} join={join} />;
  return (
    <GuestView
      view={view}
      offline={offline}
      send={send}
      add={add}
      search={search}
    />
  );
}
