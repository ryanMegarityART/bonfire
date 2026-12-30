"use client";

import { useState, type FormEvent } from "react";
import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { FormError, TextField } from "@/components/ui/text-field";
import { MAX_NAME_LENGTH } from "@/core";

/** Shown on a party link before this phone has joined. */
export function JoinForm({
  code,
  join,
  wasIn = false,
}: {
  code: string;
  join: (name: string) => Promise<string | null>;
  /** This phone was in the party and has lost its place, so say why the form is back. */
  wasIn?: boolean;
}) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(await join(name));
    setPending(false);
  }

  return (
    <main className="safe-x safe-top safe-bottom mx-auto grid min-h-dvh grid-cols-1 w-full max-w-md content-center gap-6">
      <Brand />
      <div className="grid gap-2">
        <h1 className="text-3xl font-bold">Join party {code}</h1>
        <p className="text-lg text-muted-foreground">
          {wasIn
            ? "You're no longer in this party. Join again to add songs and vote."
            : "Add songs and vote on what plays next. No account needed."}
        </p>
      </div>
      <form onSubmit={submit} className="grid gap-4">
        <TextField
          label="Your name (optional)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={MAX_NAME_LENGTH}
          autoComplete="given-name"
        />
        <FormError message={error} />
        <Button type="submit" variant="primary" size="lg" pending={pending}>
          Join the party
        </Button>
      </form>
    </main>
  );
}
