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
    <main className="safe-x safe-top safe-bottom mx-auto grid min-h-dvh grid-cols-1 w-full max-w-5xl content-center gap-10 lg:grid-cols-2 lg:items-center lg:gap-16">
      <div className="grid justify-items-center gap-3 text-center lg:justify-items-start lg:text-left">
        <Image
          src="/bonfire_logo_only_transparent.png"
          alt=""
          width={140}
          height={140}
          priority
          className="lg:-ml-5"
        />
        <h1 className="text-5xl font-bold">Bonfire</h1>
        <p className="max-w-[34ch] text-xl text-muted-foreground">
          One screen plays the music. Everyone picks what&rsquo;s next from
          their own phone.
        </p>
        <HowItWorksButton className="-ml-5 max-lg:ml-0" />
      </div>

      <div className="grid gap-8">
        {/*
         * First, so a TV remote reaches it at once. A plain link: TV browsers too old for the rest of
         * this page still follow it, and /tv is built for them.
         */}
        <a
          href="/tv"
          className={buttonVariants({
            variant: "outline",
            size: "lg",
            className: "min-h-20 text-xl",
          })}
        >
          <TvIcon aria-hidden className="size-7" />
          On a TV? Open the TV screen
        </a>
        {last ? (
          <Link
            href={`/${last.isHost ? "host" : "room"}/${last.code}`}
            className={buttonVariants({ variant: "outline", size: "lg" })}
          >
            Back to party {last.code}
          </Link>
        ) : null}
        <section className="grid gap-3">
          <Button
            variant="primary"
            size="lg"
            pending={starting}
            onClick={start}
          >
            Start a party
          </Button>
          <p className="text-muted-foreground">
            Do this on the laptop with the speakers, or on your phone and then
            play it on a TV.
          </p>
          <FormError message={startError} />
        </section>
        <form
          onSubmit={joinByCode}
          noValidate
          className="grid gap-3 border-t border-border pt-8"
        >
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
          <FormError message={codeError} />
          <Button type="submit" size="lg">
            Join
          </Button>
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
