"use client";

import { ChevronRightIcon, ScanLineIcon, TvIcon } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { FormError, TextField } from "@/components/ui/text-field";
import { screenCodeIn, spacedScreenCode } from "@/lib/screen-code";

/**
 * "Play on a TV or laptop": the host opens /tv on the big screen and scans its code with this phone, or
 * types it. Asks before moving the music, naming the party, so a mistyped code cannot send it to a
 * stranger's screen unnoticed.
 */
export function PlayOnTv({
  code,
  defaultOpen,
  link,
}: {
  /** The party's code, shown in the confirmation. */
  code: string;
  /** Open at first: on a phone, where playing elsewhere matters most. */
  defaultOpen: boolean;
  /** Resolves to a message for the host, or null when the music has moved. */
  link: (screenCode: string) => Promise<string | null>;
}) {
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const canScan = useCanScan();
  const host = useHost();

  function submit(event: FormEvent) {
    event.preventDefault();
    const screenCode = screenCodeIn(typed);
    if (screenCode) setAsking(screenCode);
    else setError("TV codes are 6 digits, shown on the TV.");
  }

  return (
    <details className="group" open={defaultOpen}>
      <summary className="flex min-h-12 w-fit cursor-pointer list-none items-center gap-2 rounded-lg text-lg font-bold outline-none focus-visible:ring-3 focus-visible:ring-ring/60 2xl:text-2xl [&::-webkit-details-marker]:hidden">
        <ChevronRightIcon
          aria-hidden
          className="size-5 transition-transform group-open:rotate-90"
        />
        <TvIcon aria-hidden className="size-5" />
        Play on a TV or laptop
      </summary>
      <div className="mt-2 grid max-w-xl gap-4">
        <ol className="grid list-decimal gap-1 pl-6 text-lg text-muted-foreground marker:font-bold marker:text-foreground">
          <li>
            On the TV, open{" "}
            <span className="font-bold break-all text-foreground">
              {host ? `${host}/tv` : "Bonfire’s TV page"}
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
        <form
          onSubmit={submit}
          noValidate
          className="flex flex-wrap items-end gap-3"
        >
          <div className="min-w-0 flex-1 basis-48">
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
          </div>
          <Button type="submit" size="lg">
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
      <ConfirmMove
        code={code}
        screenCode={asking}
        onClose={() => setAsking(null)}
        link={async (screenCode) => {
          const problem = await link(screenCode);
          if (!problem) setTyped("");
          return problem;
        }}
      />
    </details>
  );
}

/** Asks before the music moves, naming the party and the screen's code. */
export function ConfirmMove({
  code,
  screenCode,
  onClose,
  link,
}: {
  code: string;
  /** The code to link; the dialog is open while it is set. */
  screenCode: string | null;
  onClose: () => void;
  link: (screenCode: string) => Promise<string | null>;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <AlertDialog
      open={screenCode !== null}
      onOpenChange={(open) => {
        if (!open) {
          setError(null);
          onClose();
        }
      }}
    >
      <AlertDialogContent className="max-h-[calc(100dvh-var(--safe-top)-var(--safe-bottom)-2rem)] overflow-y-auto border border-border p-5 ring-0">
        <AlertDialogHeader>
          <AlertDialogTitle className="text-2xl font-bold">
            Play party {code} on the TV?
          </AlertDialogTitle>
          <AlertDialogDescription className="text-lg text-muted-foreground">
            The screen showing{" "}
            <span className="font-bold whitespace-nowrap text-foreground">
              {spacedScreenCode(screenCode ?? "")}
            </span>{" "}
            plays the music from where it is now. This phone stays the remote.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <FormError message={error} />
        <AlertDialogFooter className="-mx-5 -mb-5 border-border bg-surface p-5">
          <AlertDialogCancel variant="outline" size="md">
            Cancel
          </AlertDialogCancel>
          <Button
            variant="primary"
            pending={pending}
            onClick={async () => {
              if (!screenCode) return;
              setPending(true);
              setError(null);
              const problem = await link(screenCode);
              setPending(false);
              if (problem) setError(problem);
              else onClose();
            }}
          >
            Play it there
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** This site's address, for "open bonfire.example/tv"; null until known in the browser. */
function useHost(): string | null {
  return useSyncExternalStore(
    noSubscription,
    () => window.location.host,
    () => null,
  );
}

const noSubscription = () => () => {};

interface Detector {
  detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]>;
}
type DetectorClass = {
  new (options: { formats: string[] }): Detector;
  getSupportedFormats?: () => Promise<string[]>;
};

const detectorClass = () =>
  (window as unknown as { BarcodeDetector?: DetectorClass }).BarcodeDetector;

/** Whether this browser can read QR codes itself (Chrome on Android can; Safari cannot). */
function useCanScan(): boolean {
  const [can, setCan] = useState(false);
  useEffect(() => {
    const Detector = detectorClass();
    if (!Detector || !navigator.mediaDevices?.getUserMedia) return;
    let stale = false;
    (Detector.getSupportedFormats?.() ?? Promise.resolve(["qr_code"]))
      .then((formats) => {
        if (!stale) setCan(formats.includes("qr_code"));
      })
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, []);
  return can;
}

/** The back camera, full screen, until it sees a TV's code. */
function Scanner({
  onFound,
  onClose,
}: {
  onFound: (screenCode: string) => void;
  /** With a message when the camera could not be used. */
  onClose: (problem: string | null) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const done = useRef({ onFound, onClose });
  useEffect(() => {
    done.current = { onFound, onClose };
  }, [onFound, onClose]);

  useEffect(() => {
    const Detector = detectorClass();
    if (!Detector) return;
    const detector = new Detector({ formats: ["qr_code"] });
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    const look = async () => {
      if (stopped || !video.current) return;
      try {
        for (const { rawValue } of await detector.detect(video.current)) {
          const found = screenCodeIn(rawValue);
          if (found) return done.current.onFound(found);
        }
      } catch {
        // A frame that could not be read; try the next.
      }
      timer = setTimeout(look, 250);
    };

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "environment" }, audio: false })
      .then(async (s) => {
        stream = s;
        // Closed while the camera was starting: turn it straight off again.
        if (stopped || !video.current)
          return s.getTracks().forEach((track) => track.stop());
        video.current.srcObject = s;
        await video.current.play();
        void look();
      })
      .catch(() =>
        done.current.onClose(
          "The camera isn't available. Type the code on the TV instead.",
        ),
      );
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Scan the TV's code"
      className="safe-x safe-top safe-bottom fixed inset-0 z-50 grid grid-rows-[1fr_auto] gap-4 bg-background"
    >
      <video
        ref={video}
        muted
        playsInline
        className="size-full min-h-0 rounded-xl bg-black object-cover"
      />
      <div className="grid gap-3">
        <p className="text-lg text-muted-foreground">
          Point the camera at the code on the TV.
        </p>
        <Button size="lg" onClick={() => onClose(null)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
