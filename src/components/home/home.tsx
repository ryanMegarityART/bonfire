"use client";

import { TvIcon } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, type FormEvent } from "react";
import { HowItWorksButton } from "@/components/how-it-works/how-it-works";
import { Button, buttonVariants } from "@/components/ui/button";
import { FormError, TextField } from "@/components/ui/text-field";
import { roomApi, RoomApiError } from "@/lib/api";
import { lastPartyText, parseLastParty, rememberParty } from "@/lib/last-party";
import { cn } from "@/lib/utils";
import { normalizeRoomCode, ROOM_CODE_MAX_INPUT_LENGTH } from "@/lib/room-code";

const noSubscription = () => () => {};

/** Start a party, join one by code, or go back to the one this browser was in. */
export function Home() {
  const router = useRouter();
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const last = parseLastParty(
    useSyncExternalStore(noSubscription, lastPartyText, () => null),
  );

  async function start() {
    setStarting(true);
    setStartError(null);
    try {
      const view = await roomApi.create();
      rememberParty({ code: view.code, isHost: true });
      router.push(`/host/${view.code}`);
    } catch (e) {
      setStartError(
        e instanceof RoomApiError
          ? e.message
          : "Something went wrong. Try again.",
      );
      setStarting(false);
    }
  }

  function joinByCode(event: FormEvent) {
    event.preventDefault();
    const normalized = normalizeRoomCode(code);
    if (normalized) router.push(`/room/${normalized}`);
    else setCodeError("Codes are 6 letters, shown on the party's big screen.");
  }

  return (
    <main className="safe-x safe-top safe-bottom mx-auto grid min-h-dvh w-full max-w-5xl grid-cols-1 content-center gap-6 lg:grid-cols-2 landscape:max-lg:grid-cols-2 landscape:max-lg:items-center lg:items-center lg:gap-16">
      <div className="grid justify-items-center gap-2 text-center lg:justify-items-start lg:gap-3 lg:text-left">
        <Image
          src="/bonfire_logo_only_transparent.png"
          alt=""
          width={140}
          height={140}
          priority
          className="size-20 lg:-ml-5 lg:size-35"
        />
        <h1 className="text-4xl font-bold lg:text-5xl">Bonfire</h1>
        <p className="max-w-[34ch] text-lg text-muted-foreground lg:text-xl">
          One screen plays the music. Everyone picks what&rsquo;s next from
          their own phone.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-x-5 lg:mt-3 lg:flex-col lg:items-start lg:gap-3">
          {/*
           * Before "Start a party", so a TV remote reaches it at once, and larger on a large screen. A plain
           * link: TV browsers too old for the rest of this page still follow it, and /tv is built for them.
           */}
          <a
            href="/tv"
            className={cn(
              buttonVariants({ variant: "ghost" }),
              "px-0 text-sm lg:min-h-16 lg:border-border lg:bg-surface lg:px-6 lg:text-xl lg:text-foreground",
            )}
          >
            <TvIcon aria-hidden />
            <span>
              <span className="max-lg:hidden">On a TV? </span>
              Open the TV screen
            </span>
          </a>
          <HowItWorksButton className="px-0 text-sm lg:text-base" />
        </div>
      </div>

      <div className="grid gap-5 lg:gap-8">
        <section className="grid gap-2">
          <Button
            variant="primary"
            size="lg"
            pending={starting}
            onClick={start}
          >
            Start a party
          </Button>
          <FormError message={startError} />
          <p className="text-center text-sm text-muted-foreground lg:text-left lg:text-base">
            Best on the device with the speakers.
          </p>
          {last ? (
            <Link
              href={`/${last.isHost ? "host" : "room"}/${last.code}`}
              className={buttonVariants({ variant: "outline", size: "lg" })}
            >
              Back to party {last.code}
            </Link>
          ) : null}
        </section>
        <form onSubmit={joinByCode} noValidate className="grid gap-2">
          <div className="flex items-end gap-2">
            <TextField
              label="Join with a code"
              value={code}
              onChange={(e) => {
                setCode(e.target.value.toUpperCase());
                setCodeError(null);
              }}
              maxLength={ROOM_CODE_MAX_INPUT_LENGTH}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              className="tracking-[0.2em]"
            />
            <Button type="submit" size="lg">
              Join
            </Button>
          </div>
          <FormError message={codeError} />
        </form>
        <p className="text-sm text-muted-foreground">
          Music plays from YouTube, under the{" "}
          <a
            className="underline underline-offset-4"
            href="https://www.youtube.com/t/terms"
          >
            YouTube Terms
          </a>{" "}
          and{" "}
          <a
            className="underline underline-offset-4"
            href="https://policies.google.com/privacy"
          >
            Google Privacy Policy
          </a>
          . Parties are deleted after two quiet days.
        </p>
      </div>
    </main>
  );
}
