"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";

/** The QR code of the join link, large, with the code to type for phones that will not scan. */
export function Invite({ code }: { code: string }) {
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
      className="flex flex-wrap items-center gap-5"
    >
      <div
        className="size-48 shrink-0 overflow-hidden rounded-lg bg-white 2xl:size-64 [&_svg]:size-full"
        role="img"
        aria-label={`QR code to join party ${code}`}
        dangerouslySetInnerHTML={{ __html: join?.svg ?? "" }}
      />
      <div className="min-w-0">
        <p className="text-lg font-semibold 2xl:text-2xl">
          Scan to add songs and vote
        </p>
        <p
          className="text-4xl font-bold tracking-[0.12em] 2xl:text-6xl"
          aria-label={`Party code ${code.split("").join(" ")}`}
        >
          {code}
        </p>
        <p className="text-sm break-all text-muted-foreground 2xl:text-lg">
          {join ? `or type the code at ${join.host}` : " "}
        </p>
      </div>
    </section>
  );
}
