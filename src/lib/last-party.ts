/** The party this browser was last in, so the home page can offer the way back. */
export interface LastParty {
  code: string;
  isHost: boolean;
}

const KEY = "bonfire:last-party";

/** Remembers (or with null forgets) the party. Does nothing when storage is refused. */
export function rememberParty(party: LastParty | null): void {
  try {
    if (party) localStorage.setItem(KEY, JSON.stringify(party));
    else localStorage.removeItem(KEY);
  } catch {
    // Private browsing can refuse storage; the code still gets people back in.
  }
}

/** The remembered party as stored text, stable between calls so React can compare it; null when none. */
export function lastPartyText(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/** Reads what `lastPartyText` returned; null when it is missing or not what this version writes. */
export function parseLastParty(text: string | null): LastParty | null {
  try {
    const party = JSON.parse(text ?? "null") as Partial<LastParty> | null;
    return party &&
      typeof party.code === "string" &&
      /^[A-Z]{6}$/.test(party.code)
      ? { code: party.code, isHost: party.isHost === true }
      : null;
  } catch {
    return null;
  }
}
