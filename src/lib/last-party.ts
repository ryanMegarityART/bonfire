/** The party this browser was last in, so the home page can offer the way back. */
export interface LastParty {
  code: string;
  isHost: boolean;
}

const KEY = "bonfire:last-party";

const NAME_KEY = "bonfire:name";

/** Remembers the name this browser last joined with. Does nothing when storage is refused. */
export function rememberName(name: string): void {
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    // As in rememberParty: it only saves typing.
  }
}

/** The name this browser last joined with; empty when none. */
export function lastName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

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
