"use client";

import { CirclePlayIcon } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import {
  HOW_IT_WORKS_SECONDS,
  markOffered,
  wasOffered,
} from "@/lib/how-it-works";

/** The dialog and its video load only once someone asks to watch, so the page itself stays as light. */
const HowItWorksDialog = dynamic(
  () => import("./how-it-works-dialog").then((m) => m.HowItWorksDialog),
  { ssr: false },
);

/** "See how it works": opens the how-to video. Never the main button on a page. */
export function HowItWorksButton({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="ghost"
        size="md"
        className={className}
        onClick={() => {
          markOffered();
          setOpen(true);
        }}
      >
        <CirclePlayIcon aria-hidden />
        See how it works
      </Button>
      {open ? <HowItWorksDialog onClose={() => setOpen(false)} /> : null}
    </>
  );
}

const noSubscription = () => () => {};
/** Read once per page load, so the offer stays put until it is answered even though it is marked at once. */
let offeredAtFirstLook: boolean | undefined;
const offeredBefore = () => (offeredAtFirstLook ??= wasOffered());

/**
 * Offers the video once, to a browser that has never been offered it: a new host. "No thanks" hides it;
 * either way it is not offered again.
 */
export function HowItWorksOffer() {
  const offered = useSyncExternalStore(
    noSubscription,
    offeredBefore,
    () => true,
  );
  const [dismissed, setDismissed] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!offered) markOffered();
  }, [offered]);
  if (offered || dismissed) return null;
  return (
    <section
      aria-label="New to Bonfire?"
      className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-border bg-surface px-4 py-3"
    >
      <p className="min-w-0 flex-1 basis-56 text-muted-foreground">
        New to Bonfire? A {HOW_IT_WORKS_SECONDS}-second video shows how a party
        works.
      </p>
      <div className="flex gap-2">
        <Button size="sm" onClick={() => setOpen(true)}>
          <CirclePlayIcon aria-hidden />
          Watch it
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setDismissed(true)}>
          No thanks
        </Button>
      </div>
      {open ? (
        <HowItWorksDialog
          onClose={() => {
            setOpen(false);
            setDismissed(true);
          }}
        />
      ) : null}
    </section>
  );
}
