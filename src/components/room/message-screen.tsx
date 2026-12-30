import Link from "next/link";
import type { ReactNode } from "react";
import { buttonVariants } from "@/components/ui/button";
import { Brand } from "@/components/brand";

/** A whole page that says one thing, with a way on. */
export function MessageScreen({
  title,
  children,
  link = { href: "/", label: "Back to the start" },
}: {
  title: string;
  children?: ReactNode;
  link?: { href: string; label: string };
}) {
  return (
    <main className="safe-x safe-top safe-bottom mx-auto grid min-h-dvh w-full max-w-md content-center justify-items-start gap-5">
      <Brand />
      <h1 className="text-3xl font-bold">{title}</h1>
      {children}
      <Link href={link.href} className={buttonVariants({ size: "lg" })}>
        {link.label}
      </Link>
    </main>
  );
}

/** Shown until the first answer from the server. */
export function LoadingScreen({ offline }: { offline: boolean }) {
  return (
    <main className="safe-x safe-top safe-bottom mx-auto grid min-h-dvh w-full max-w-md content-center gap-5">
      <Brand />
      <p role="status" className="text-lg text-muted-foreground">
        {offline
          ? "Can't reach the party. Check your connection; this page keeps trying."
          : "Finding the party…"}
      </p>
    </main>
  );
}

/** Shown when a party this browser was in is no longer there. */
export function PartyOver() {
  return (
    <MessageScreen title="The party is over">
      <p className="text-lg text-muted-foreground">
        Thanks for coming. You can start another one any time.
      </p>
    </MessageScreen>
  );
}
