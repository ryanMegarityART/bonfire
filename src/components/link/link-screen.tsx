"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Brand } from "@/components/brand";
import { Button, buttonVariants } from "@/components/ui/button";
import { FormError } from "@/components/ui/text-field";
import { roomApi, RoomApiError } from "@/lib/api";
import { lastPartyText, parseLastParty, rememberParty } from "@/lib/last-party";
import { screenCodeIn, spacedScreenCode } from "@/lib/screen-code";

/** What this phone can do with the TV it scanned. */
type Situation =
  | { kind: "checking" }
  /** It hosts party `code`: ask before moving the music there. */
  | { kind: "host"; code: string }
  /** It is a guest at a party: only the host can choose the TV. */
  | { kind: "guest"; code: string }
  /** No party here: start one and play it on the TV. */
  | { kind: "none" };

const message = (e: unknown) =>
  e instanceof RoomApiError ? e.message : "Something went wrong. Try again.";

/**
 * /link/:code on the phone that scanned a TV. The host's phone confirms, naming the party, and the TV plays
 * it; a phone with no party starts one there. A guest's phone cannot move the party: the server would
 * refuse it anyway, and this says so before anyone tries.
 */
export function LinkScreen({ screenCode: raw }: { screenCode: string }) {
  const router = useRouter();
  const screenCode = screenCodeIn(raw);
  const [situation, setSituation] = useState<Situation>({ kind: "checking" });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    const last = parseLastParty(lastPartyText());
    const settle = (next: Situation) => {
      if (!stale) setSituation(next);
    };
    if (!last) settle({ kind: "none" });
    else
      roomApi.view(last.code).then(
        (view) =>
          settle(
            view?.isHost
              ? { kind: "host", code: last.code }
              : view?.you
                ? { kind: "guest", code: last.code }
                : { kind: "none" },
          ),
        () => settle({ kind: "none" }),
      );
    return () => {
      stale = true;
    };
  }, []);

  async function act(work: () => Promise<string>) {
    setPending(true);
    setError(null);
    try {
      router.replace(`/host/${await work()}`);
    } catch (e) {
      setError(message(e));
      setPending(false);
    }
  }

  const playThere = (code: string) =>
    act(async () => {
      await roomApi.link(code, screenCode!);
      return code;
    });

  const startHere = () =>
    act(async () => {
      const view = await roomApi.create();
      rememberParty({ code: view.code, isHost: true });
      try {
        await roomApi.link(view.code, screenCode!);
      } catch (e) {
        // The party exists: go to it, where the TV can be tried again.
        router.replace(`/host/${view.code}`);
        throw e;
      }
      return view.code;
    });

  const spaced = screenCode ? spacedScreenCode(screenCode) : raw;

  return (
    <main className="safe-x safe-top safe-bottom mx-auto grid min-h-dvh w-full max-w-md content-center justify-items-start gap-5">
      <Brand />
      {!screenCode ? (
        <>
          <h1 className="text-3xl font-bold">That isn&rsquo;t a TV code</h1>
          <p className="text-lg text-muted-foreground">
            TV codes are 6 digits. Scan the code on the TV again.
          </p>
        </>
      ) : situation.kind === "checking" ? (
        <p role="status" className="text-lg text-muted-foreground">
          Finding your party…
        </p>
      ) : situation.kind === "host" ? (
        <>
          <h1 className="text-3xl font-bold">
            Play party {situation.code} on the TV?
          </h1>
          <p className="text-lg text-muted-foreground">
            The screen showing{" "}
            <span className="font-bold whitespace-nowrap text-foreground">
              {spaced}
            </span>{" "}
            plays the music from where it is now. This phone stays the remote.
          </p>
          <Button
            variant="primary"
            size="lg"
            className="w-full"
            pending={pending}
            onClick={() => playThere(situation.code)}
          >
            Play it on the TV
          </Button>
          <Link
            href={`/host/${situation.code}`}
            className={buttonVariants({ size: "lg", className: "w-full" })}
          >
            Not now
          </Link>
        </>
      ) : (
        <>
          <h1 className="text-3xl font-bold">
            {situation.kind === "guest"
              ? "Only the host can choose the TV"
              : "Start a party on this TV?"}
          </h1>
          <p className="text-lg text-muted-foreground">
            {situation.kind === "guest"
              ? `You're a guest at party ${situation.code}. Ask the host to scan the TV with the phone that started the party.`
              : `This phone hosts no party yet. Start one, and the screen showing ${spaced} plays its music while this phone is the remote.`}
          </p>
          {situation.kind === "guest" ? (
            <Link
              href={`/room/${situation.code}`}
              className={buttonVariants({ size: "lg", className: "w-full" })}
            >
              Back to party {situation.code}
            </Link>
          ) : null}
          <Button
            variant={situation.kind === "guest" ? "outline" : "primary"}
            size="lg"
            className="w-full"
            pending={pending}
            onClick={startHere}
          >
            {situation.kind === "guest"
              ? "Start my own party instead"
              : "Start a party"}
          </Button>
        </>
      )}
      <FormError message={error} />
    </main>
  );
}
