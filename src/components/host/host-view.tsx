"use client";

import { ChevronRightIcon, TvIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Brand } from "@/components/brand";
import { HowItWorksOffer } from "@/components/how-it-works/how-it-works";
import { AddSong } from "@/components/room/add-song";
import { Notices } from "@/components/room/notices";
import { OverlayRegion } from "@/components/ui/overlay-region";
import type { Track } from "@/core";
import type { TvCode } from "@/lib/screen-code";
import { useMedia } from "@/lib/use-media";
import { cn } from "@/lib/utils";
import type { PlaybackStatus } from "@/player/playback";
import type { ClientCommand, RoomView } from "@/server/service";
import { EndParty } from "./end-party";
import { GuestList } from "./guest-list";
import { HostQueue } from "./host-queue";
import {
  HostBar,
  HostSheets,
  useHostSheet,
  type SheetName,
} from "./host-sheets";
import { Invite } from "./invite";
import { NowPlaying } from "./now-playing";
import { OnTheTv } from "./on-the-tv";
import { PlayOnTv } from "./play-on-tv";
import { PlayerElsewhere } from "./player-elsewhere";
import { StartMusic, StartPanel } from "./start-panel";

export interface HostViewProps {
  view: RoomView;
  offline: boolean;
  /** A phone, where the music stops when the page is left. */
  isPhone: boolean;
  status: PlaybackStatus;
  /** The player's own element; only given once the music has started here. */
  player: ReactNode;
  send: (command: ClientCommand) => Promise<string | null>;
  add: (link: string) => Promise<string | null>;
  search: (query: string) => Promise<Track[]>;
  onStart: () => Promise<string | null>;
  onTapToPlay: () => void;
  /**
   * Set while another tab plays the music: moves it here. Until then this tab has no player, Pause or Skip,
   * so nothing here acts on a player that is out of sight.
   */
  onTakeOver: (() => void) | null;
  /** Moves the music to the TV showing this code. */
  onLink: (tv: TvCode) => Promise<string | null>;
  /** Brings the music back from the TV to this browser. */
  onPlayHere: () => Promise<string | null>;
  /** Ends the party for everyone. */
  onEnd: () => Promise<string | null>;
  /** A sheet open from the start, for QA pictures. */
  initialSheet?: SheetName;
}

/** Room for the player and the queue side by side, with everything else open around them. */
const WIDE = "(min-width: 64rem)";

/**
 * The host's screen: a player with the queue under it. A laptop shows everything at once; a phone keeps the
 * player, the song and the queue on screen and opens the rest as sheets. Everything sits beside or below
 * the player, never over it (YouTube's terms), and the player stays the same element throughout, so
 * nothing here reloads it. Once the music plays on a TV, the player's place says so and this is the remote.
 */
export function HostView(props: HostViewProps) {
  const { view, onTakeOver } = props;
  const wide = useMedia(WIDE);
  const player = view.onScreen || onTakeOver ? null : props.player;

  return (
    <main
      className={
        wide
          ? "safe-x safe-top safe-bottom mx-auto grid w-full max-w-[110rem] grid-cols-[minmax(0,1.65fr)_minmax(22rem,1fr)] grid-rows-[auto_auto_1fr] content-start gap-x-10 gap-y-6"
          : cn(
              // Exactly the screen's height: only the queue scrolls. When that is too little (a tiny screen,
              // very large text), the parts keep their least heights and the page scrolls.
              "safe-top mx-auto flex h-dvh w-full max-w-3xl flex-col gap-2 landscape:max-w-none",
              // On its side, the player keeps the left half and everything else the right.
              player &&
                "landscape:grid landscape:grid-cols-2 landscape:grid-rows-[auto_1fr] landscape:gap-x-0",
            )
      }
    >
      <header
        className={cn(
          "flex shrink-0 items-center justify-between gap-4",
          wide ? "col-span-2" : "safe-x",
          !wide && player && "landscape:pr-0",
        )}
      >
        <Brand />
        <p className="text-right text-sm text-muted-foreground lg:text-base 2xl:text-xl">
          {wide ? null : (
            <span className="block font-bold tracking-widest text-foreground">
              {view.code}
            </span>
          )}
          {view.guests === 1 ? "1 guest" : `${view.guests} guests`}
        </p>
      </header>

      {/* The player's place is the same one in both layouts, so turning a tablet does not reload it. */}
      <div
        className={
          wide
            ? "grid grid-cols-1 content-start gap-5"
            : cn(
                "safe-x shrink-0",
                player
                  ? "landscape:pr-0 landscape:pb-(--safe-bottom)"
                  : "hidden",
              )
        }
      >
        {wide ? (
          <>
            <News {...props} />
            <HowItWorksOffer />
          </>
        ) : null}
        {player ?? (wide ? <NoPlayer {...props} /> : null)}
        {wide ? <BesideThePlayer {...props} /> : null}
      </div>

      {wide ? (
        <Everything {...props} />
      ) : (
        <PhoneRegion {...props} hasPlayer={player !== null} />
      )}
    </main>
  );
}

/** Whether the next step is getting people in: nobody has joined and nothing waits or plays. */
const needsGuests = (view: RoomView) =>
  view.guests === 0 && view.queue.length === 0 && !view.current;

/** What the host should know now: a lost connection, a passed-over song, songs that keep failing. */
function News({ view, offline }: HostViewProps) {
  return (
    <>
      <Notices notice={view.notice} offline={offline} />
      {view.pauseReason === "failing" ? (
        <p
          role="alert"
          className="rounded-lg border border-danger/60 bg-surface-raised px-4 py-3 lg:text-lg"
        >
          {view.onScreen ? "The TV" : "This browser"} couldn&rsquo;t play the
          last few songs, so the music is paused. Every song is still in the
          queue. Press Resume to try again
          {view.onScreen ? ", or play it on this phone instead." : "."}
        </p>
      ) : null}
    </>
  );
}

/** What stands in the player's place while there is none here. */
function NoPlayer({
  view,
  isPhone,
  onStart,
  onPlayHere,
  onTakeOver,
}: HostViewProps) {
  if (view.onScreen)
    return (
      <OnTheTv
        started={view.started}
        lost={view.screenLost === true}
        waiting={view.queue.length}
        isPhone={isPhone}
        onStart={onStart}
        onPlayHere={onPlayHere}
      />
    );
  if (onTakeOver) return <PlayerElsewhere onTakeOver={onTakeOver} />;
  return <StartPanel waiting={view.queue.length} onStart={onStart} />;
}

/** The laptop's left column under the player. */
function BesideThePlayer({
  view,
  isPhone,
  status,
  send,
  onTapToPlay,
  onTakeOver,
  onLink,
}: HostViewProps) {
  return (
    <>
      {view.started ? (
        <NowPlaying
          view={view}
          controls={!onTakeOver}
          compact={false}
          status={status}
          send={send}
          onTapToPlay={onTapToPlay}
        />
      ) : null}
      {view.onScreen ? null : (
        <details className="group" open={isPhone}>
          <summary className="flex min-h-12 w-fit cursor-pointer list-none items-center gap-2 rounded-lg text-lg font-bold outline-none focus-visible:ring-3 focus-visible:ring-ring/60 2xl:text-2xl [&::-webkit-details-marker]:hidden">
            <ChevronRightIcon
              aria-hidden
              className="size-5 transition-transform group-open:rotate-90"
            />
            <TvIcon aria-hidden className="size-5" />
            Play on a TV or laptop
          </summary>
          <div className="mt-2">
            <PlayOnTv code={view.code} link={onLink} />
          </div>
        </details>
      )}
    </>
  );
}

/** The rest of the laptop's screen: the invitation and queue beside the player, the host's tools below. */
function Everything({ view, send, add, search, onEnd }: HostViewProps) {
  return (
    <>
      <div className="row-span-2 grid grid-cols-1 content-start gap-8">
        <Invite code={view.code} layout="wide" />
        <HostQueue
          queue={view.queue}
          scrolls={false}
          empty="Nothing waiting. Scan the code to add the first song."
          send={send}
        />
      </div>
      <div className="grid grid-cols-1 content-start gap-6 border-t border-border pt-5">
        <AddSong
          add={add}
          search={view.canSearch ? search : null}
          buttonVariant="outline"
        />
        <GuestList
          guests={view.guestList ?? []}
          folded
          onRemove={(memberId) => send({ type: "remove-guest", memberId })}
          onRemoveWithoutVotes={() =>
            send({ type: "remove-guests-without-votes" })
          }
        />
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-border pt-5">
          <p className="min-w-0 flex-1 basis-60 text-muted-foreground">
            Left alone, a party ends by itself after 48 hours.
          </p>
          <EndParty onEnd={onEnd} />
        </div>
      </div>
    </>
  );
}

/**
 * The phone's screen under the player (or all of it, while there is none): the song, the queue and the bar.
 * Sheets and confirmations open inside it, so they never reach the player.
 */
function PhoneRegion({
  hasPlayer,
  ...props
}: HostViewProps & { hasPlayer: boolean }) {
  const { view, isPhone, status, send, onTapToPlay, onTakeOver, onStart } =
    props;
  const sheet = useHostSheet(props.initialSheet);
  const sides = hasPlayer
    ? "safe-x landscape:pl-5"
    : // Without a player this is the whole width, on its side too.
      "safe-x";
  const lonely = needsGuests(view) && !view.onScreen && !onTakeOver;

  return (
    <OverlayRegion
      className={cn(
        "flex min-h-64 flex-1 flex-col",
        hasPlayer &&
          "landscape:col-start-2 landscape:row-span-2 landscape:row-start-1",
      )}
    >
      <div
        className={cn(
          "flex min-h-0 flex-1 flex-col gap-3",
          sides,
          !hasPlayer && "landscape:flex-row landscape:gap-6",
        )}
      >
        {hasPlayer ? null : (
          <div className="shrink-0 landscape:flex-1">
            {lonely && !view.started ? (
              <Invite code={view.code} layout="large" />
            ) : (
              <NoPlayer {...props} />
            )}
          </div>
        )}
        <div className="flex min-h-0 flex-1 flex-col gap-2">
          <HowItWorksOffer onWatch={() => sheet.show("how")} />
          <News {...props} />
          {view.started ? (
            <NowPlaying
              view={view}
              controls={!onTakeOver}
              compact
              status={status}
              send={send}
              onTapToPlay={onTapToPlay}
            />
          ) : null}
          {isPhone && view.current && hasPlayer ? (
            <p className="text-sm text-muted-foreground">
              Plays only while this page is open.
            </p>
          ) : null}
          {!lonely ? (
            <HostQueue
              queue={view.queue}
              scrolls
              empty="Nothing waiting. Add a song, or let your guests."
              send={send}
            />
          ) : view.started ? (
            <Invite code={view.code} layout="small" />
          ) : (
            <div className="grid gap-2">
              <StartMusic onStart={onStart} variant="outline" />
            </div>
          )}
        </div>
      </div>
      <div
        className={cn(
          "shrink-0 border-t border-border py-1 pb-[max(0.25rem,var(--safe-bottom))]",
          sides,
        )}
      >
        <HostBar onTv={view.onScreen} sheet={sheet} />
      </div>
      <HostSheets sheet={sheet} className={sides} host={props} />
    </OverlayRegion>
  );
}
