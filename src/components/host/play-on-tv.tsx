"use client";

import { ScanLineIcon } from "lucide-react";
import { useState, useSyncExternalStore, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { CopyButton } from "@/components/ui/copy-button";
import { FormError, TextField } from "@/components/ui/text-field";
import { screenCodeIn, spacedScreenCode } from "@/lib/screen-code";
import { Scanner, useCanScan } from "./tv-scanner";

/**
 * Moving the music to a TV or laptop: the host opens /tv on the big screen and scans its code with this
 * phone, or types it. Asks before moving the music, naming the party, so a mistyped code cannot send it to a
 * stranger's screen unnoticed.
 */
export function PlayOnTv({
  code,
  link,
}: {
  /** The party's code, shown in the confirmation. */
  code: string;
  /** Resolves to a message for the host, or null when the music has moved. */
  link: (screenCode: string) => Promise<string | null>;
}) {
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const canScan = useCanScan();
  const site = useSite();

  function submit(event: FormEvent) {
    event.preventDefault();
    const screenCode = screenCodeIn(typed);
    if (screenCode) setAsking(screenCode);
    else setError("TV codes are 6 digits, shown on the TV.");
  }

  return (
    <>
      <div className="grid max-w-xl gap-3 lg:gap-4">
        <ol className="grid list-decimal gap-1 pl-6 text-muted-foreground marker:font-bold marker:text-foreground lg:text-lg">
          <li>
            <span className="flex flex-wrap items-center justify-between gap-x-3">
              On the TV, open
              {site ? (
                <CopyButton text={`${site.origin}/tv`} label="Copy TV link" />
              ) : null}
            </span>
            <span className="font-bold break-all text-foreground select-text">
              {site ? `${site.host}/tv` : "Bonfire’s TV page"}
            </span>
          </li>
          <li>
            {canScan
              ? "Scan the code it shows, or type it here."
              : "Scan the code it shows with this phone’s camera, or type it here."}
          </li>
        </ol>
        {canScan ? (
          <Button
            size="lg"
            className="w-fit"
            onClick={() => {
              setError(null);
              setScanning(true);
            }}
          >
            <ScanLineIcon aria-hidden />
            Scan the TV&rsquo;s code
          </Button>
        ) : null}
        <form onSubmit={submit} noValidate className="flex items-end gap-2">
          <TextField
            label="Code on the TV"
            value={typed}
            onChange={(e) => {
              setTyped(e.target.value);
              setError(null);
            }}
            inputMode="numeric"
            autoComplete="off"
            maxLength={9}
            className="tracking-[0.2em] tabular-nums"
          />
          <Button type="submit" size="lg" className="px-4">
            Play it there
          </Button>
        </form>
        <FormError message={error} />
      </div>
      {scanning ? (
        <Scanner
          onFound={(screenCode) => {
            setScanning(false);
            setAsking(screenCode);
          }}
          onClose={(problem) => {
            setScanning(false);
            setError(problem);
          }}
        />
      ) : null}
      <ConfirmDialog
        open={asking !== null}
        onClose={() => setAsking(null)}
        title={`Play party ${code} on the TV?`}
        description={
          <>
            The screen showing{" "}
            <span className="font-bold whitespace-nowrap text-foreground">
              {spacedScreenCode(asking ?? "")}
            </span>{" "}
            plays the music from where it is now. This phone stays the remote.
          </>
        }
        confirmLabel="Play it there"
        confirmVariant="primary"
        onConfirm={async () => {
          if (!asking) return null;
          const problem = await link(asking);
          if (!problem) setTyped("");
          return problem;
        }}
      />
    </>
  );
}

/** This site's address, for "open bonfire.example/tv"; null until known in the browser. */
function useSite(): Location | null {
  return useSyncExternalStore(
    noSubscription,
    () => window.location,
    () => null,
  );
}

const noSubscription = () => () => {};
