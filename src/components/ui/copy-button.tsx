"use client";

import { CheckIcon, CopyIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

/**
 * Copies `text` and says so for two seconds. When the browser refuses (an insecure page, or permission
 * denied) it asks for a long press instead, so keep the text itself selectable beside it.
 */
export function CopyButton({ text, label }: { text: string; label: string }) {
  const [result, setResult] = useState<"copied" | "failed" | null>(null);

  useEffect(() => {
    if (result !== "copied") return;
    const timer = setTimeout(() => setResult(null), 2000);
    return () => clearTimeout(timer);
  }, [result]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setResult("copied");
    } catch {
      setResult("failed");
    }
  }

  return (
    <>
      <Button className="w-fit" onClick={copy}>
        {result === "copied" ? (
          <CheckIcon aria-hidden />
        ) : (
          <CopyIcon aria-hidden />
        )}
        {result === "copied" ? "Copied" : label}
      </Button>
      <span role="status" className={result === "failed" ? "" : "sr-only"}>
        {result === "copied" ? "Copied" : null}
        {result === "failed"
          ? "Couldn’t copy. Press and hold the address instead."
          : null}
      </span>
    </>
  );
}
