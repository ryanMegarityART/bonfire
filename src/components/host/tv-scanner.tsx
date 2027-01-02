"use client";

import { Dialog } from "@base-ui/react/dialog";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useOverlayContainer } from "@/components/ui/overlay-region";
import { scannedTvCode, type TvCode } from "@/lib/screen-code";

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
export function useCanScan(): boolean {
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

interface ScannerProps {
  onFound: (tv: TvCode) => void;
  /** With a message when the camera could not be used. */
  onClose: (problem: string | null) => void;
}

/**
 * The back camera until it sees a TV's code, over the OverlayRegion it was opened in or else the whole page.
 * It holds the keyboard focus and closes on Esc, like the sheets.
 */
export function Scanner(props: ScannerProps) {
  return (
    <Dialog.Root
      open
      modal="trap-focus"
      onOpenChange={(open) => (open ? null : props.onClose(null))}
    >
      <Dialog.Portal container={useOverlayContainer()}>
        <Dialog.Popup
          aria-label="Scan the TV's code"
          className="safe-x safe-top safe-bottom fixed inset-0 z-50 grid grid-rows-[minmax(0,1fr)_auto] gap-4 bg-background outline-none"
        >
          <Camera {...props} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** What the camera sees, looked at four times a second; it is on only while this is on the page. */
function Camera({ onFound, onClose }: ScannerProps) {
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
        const codes = await detector.detect(video.current);
        // Closed while this frame was being read: what it shows no longer counts.
        if (stopped) return;
        for (const { rawValue } of codes) {
          const found = scannedTvCode(rawValue);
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
      .catch(() => {
        // Closing it also interrupts a camera that is starting, which is no problem to report.
        if (stopped) return;
        done.current.onClose(
          "The camera isn't available. Type the code on the TV instead.",
        );
      });
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  return (
    <>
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
    </>
  );
}
