"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { PlayerClaim } from "@/player/player-claim";

/**
 * Makes sure only one of this browser's tabs plays party `code`, while `active`. `here` is whether this is
 * that tab, or null until known; `takeOver` moves the music to this tab.
 */
export function usePlayerClaim(
  code: string,
  active: boolean,
): { here: boolean | null; takeOver: () => void } {
  const [here, setHere] = useState<boolean | null>(null);
  const claim = useRef<PlayerClaim | null>(null);

  useEffect(() => {
    if (!active) return;
    const current = new PlayerClaim({
      locks: navigator.locks,
      name: `bonfire:player:${code}`,
      isVisible: () => !document.hidden,
      onChange: setHere,
    });
    claim.current = current;
    current.start();
    const onVisibility = () => current.visibilityChanged();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      current.stop();
      claim.current = null;
      setHere(null);
    };
  }, [code, active]);

  return { here, takeOver: useCallback(() => claim.current?.takeOver(), []) };
}
