"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

/** How much room the invitation has. */
const LAYOUTS = {
  /** The laptop's column: the code beside the QR code, read across a room. */
  wide: {
    section: "flex-wrap gap-5",
    qr: "size-48 2xl:size-64",
    title: "text-lg 2xl:text-2xl",
    code: "text-4xl 2xl:text-6xl",
    address: "2xl:text-lg",
  },
  /** The main thing on a phone: one above the other, or side by side when there is little height. */
  large: {
    section:
      "flex-col gap-3 text-center short:flex-row short:justify-center short:text-left",
    qr: "size-52 short:size-36",
    title: "text-lg short:text-base",
    code: "text-4xl short:text-2xl",
    address: "",
  },
  /** Under a player on a phone. */
  small: {
    section: "gap-4",
    qr: "size-36",
    title: "",
    code: "text-2xl",
    address: "",
  },
} as const;

/** The QR code of the join link, with the code to type for phones that will not scan. */
export function Invite({
  code,
  layout,
}: {
  code: string;
  layout: keyof typeof LAYOUTS;
}) {
  const look = LAYOUTS[layout];
  const [join, setJoin] = useState<{ svg: string; host: string } | null>(null);

  useEffect(() => {
    let stale = false;
    // The address is only known in the browser. Dark on white: some phone cameras cannot read inverted codes.
    QRCode.toString(`${window.location.origin}/room/${code}`, {
      type: "svg",
      margin: 2,
      errorCorrectionLevel: "M",
    }).then(
      (svg) => {
        if (!stale) setJoin({ svg, host: window.location.host });
      },
      (error: unknown) => console.error("could not draw the QR code:", error),
    );
    return () => {
      stale = true;
    };
  }, [code]);

  return (
    <section
      aria-label="Join this party"
      className={cn("flex items-center", look.section)}
    >
      <div
        className={cn(
          "shrink-0 overflow-hidden rounded-lg bg-white [&_svg]:size-full",
          look.qr,
        )}
        role="img"
        aria-label={`QR code to join party ${code}`}
        dangerouslySetInnerHTML={{ __html: join?.svg ?? "" }}
      />
      <div className="min-w-0">
        <p className={cn("font-semibold", look.title)}>
          Scan to add songs and vote
        </p>
        <p
          className={cn("font-bold tracking-[0.12em]", look.code)}
          aria-label={`Party code ${code.split("").join(" ")}`}
        >
          {code}
        </p>
        <p className={cn("text-sm text-muted-foreground", look.address)}>
          or type the code at{" "}
          <span className="inline-block break-all">{join?.host}</span>
        </p>
      </div>
    </section>
  );
}
