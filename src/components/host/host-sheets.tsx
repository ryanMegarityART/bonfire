"use client";

import {
  EllipsisIcon,
  PlusIcon,
  QrCodeIcon,
  TvIcon,
  type LucideIcon,
} from "lucide-react";
import { useRef, useState } from "react";
import {
  HowItWorksOpener,
  InlineHowItWorksVideo,
} from "@/components/how-it-works/how-it-works";
import { AddSong } from "@/components/room/add-song";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import type { HostViewProps } from "./host-view";
import { EndParty } from "./end-party";
import { GuestList } from "./guest-list";
import { Invite } from "./invite";
import { PlayOnTv } from "./play-on-tv";

/** What the phone's bottom bar opens; "how" is reached from "more" or from the offer to a new host. */
export type SheetName = "add" | "invite" | "tv" | "more" | "how";

const TITLES: Record<SheetName, string> = {
  add: "Add a song",
  invite: "Invite guests",
  tv: "Play on a TV or laptop",
  more: "Your party",
  how: "How Bonfire works",
};

/** The open sheet; the name outlasts `open`, so a closing sheet keeps its content on the way out. */
export function useHostSheet(initial: SheetName | null = null) {
  const [state, setState] = useState<{ open: boolean; name: SheetName }>({
    open: initial !== null,
    name: initial ?? "add",
  });
  return {
    ...state,
    show: (name: SheetName) => setState({ open: true, name }),
    close: () => setState((now) => ({ ...now, open: false })),
  };
}

type HostSheet = ReturnType<typeof useHostSheet>;

/** The phone's bottom bar, within reach of a thumb: everything but the music itself, one tap away. */
export function HostBar({
  onTv,
  sheet,
}: {
  /** The music is on a TV already, so the panel above says so and offers the way back. */
  onTv: boolean;
  sheet: HostSheet;
}) {
  const items: [SheetName, string, LucideIcon][] = [
    ["add", "Add a song", PlusIcon],
    ["invite", "Invite", QrCodeIcon],
    ["tv", "TV", TvIcon],
    ["more", "More", EllipsisIcon],
  ];
  return (
    <div
      role="group"
      aria-label="Party"
      className="grid auto-cols-fr grid-flow-col gap-1"
    >
      {items
        .filter(([name]) => !(onTv && name === "tv"))
        .map(([name, label, Icon]) => (
          <button
            key={name}
            type="button"
            aria-haspopup="dialog"
            className="grid min-h-14 content-center justify-items-center gap-0.5 rounded-lg text-sm font-semibold transition-colors outline-none hover:bg-surface-raised focus-visible:ring-3 focus-visible:ring-ring/60 active:bg-surface-raised"
            onClick={() => sheet.show(name)}
          >
            <Icon aria-hidden className="size-6" />
            {label}
          </button>
        ))}
    </div>
  );
}

/** The sheet the bar opened, filling the region under the player. */
export function HostSheets({
  sheet,
  className,
  host,
}: {
  sheet: HostSheet;
  className?: string;
  host: HostViewProps;
}) {
  const popup = useRef<HTMLDivElement>(null);
  const { view } = host;
  const { name } = sheet;
  return (
    <Sheet
      // Once a TV has the music, the sheet that sent it there is done.
      open={sheet.open && !(name === "tv" && view.onScreen)}
      onOpenChange={(open) => (open ? null : sheet.close())}
    >
      <SheetContent
        ref={popup}
        title={TITLES[name]}
        className={className}
        // Straight to typing where that is all there is to do; elsewhere the keyboard would hide the rest.
        initialFocus={() =>
          (name === "add" && popup.current?.querySelector("input")) ||
          popup.current
        }
        footer={
          name === "more" ? (
            <div className="grid gap-2">
              <div className="grid grid-cols-2 gap-2">
                <HowItWorksOpener onOpen={() => sheet.show("how")} />
                <EndParty onEnd={host.onEnd} />
              </div>
              <p className="text-center text-sm text-muted-foreground">
                Left alone, a party ends by itself after 48 hours.
              </p>
            </div>
          ) : undefined
        }
      >
        {name === "add" ? (
          <AddSong
            add={host.add}
            search={view.canSearch ? host.search : null}
          />
        ) : name === "invite" ? (
          <Invite code={view.code} layout="large" />
        ) : name === "tv" ? (
          <div className="grid gap-4">
            <PlayOnTv
              code={view.code}
              link={async (screenCode) => {
                const problem = await host.onLink(screenCode);
                // Closed, not only hidden below: else it is back when the music returns to this phone.
                if (!problem) sheet.close();
                return problem;
              }}
            />
            {host.isPhone ? (
              <p className="text-sm text-muted-foreground">
                On this phone, music plays only while this page is open. For the
                whole evening, play it on a TV or laptop.
              </p>
            ) : null}
          </div>
        ) : name === "more" ? (
          <GuestList
            guests={view.guestList ?? []}
            folded={false}
            onRemove={(memberId) =>
              host.send({ type: "remove-guest", memberId })
            }
            onRemoveWithoutSongs={() =>
              host.send({ type: "remove-guests-without-songs" })
            }
          />
        ) : (
          <InlineHowItWorksVideo />
        )}
      </SheetContent>
    </Sheet>
  );
}
