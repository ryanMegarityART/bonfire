import { randomInt, type Rng } from "@/core/rng";

/** Consonants only, minus look-alikes: no vowels (no accidental words), no I/L/O/Q/U/Y confusion. */
export const ROOM_CODE_ALPHABET = "BCDFGHJKMNPRSTVWXZ";

/**
 * Length of a room code: 18^6 is about 34 million codes. The code is the only secret guarding a
 * party (anyone who has it can join), so it is long enough that guessing one
 * through the join and read rate limits is hopeless, and still easy to read out across a room.
 */
export const ROOM_CODE_LENGTH = 6;

/**
 * The longest text a code field accepts. Room for a pasted code with a space
 * or dash in it ("KTB MR", "ktb-mr", even with stray spaces around it).
 */
export const ROOM_CODE_MAX_INPUT_LENGTH = 16;

/** Only the codes' own letters, anchored, so any other text is rejected. */
const VALID_CODE = new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`);

/** Makes a random shareable room code such as "KTBMRW". */
export function generateRoomCode(rng: Rng): string {
  let code = "";
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    code += ROOM_CODE_ALPHABET[randomInt(rng, ROOM_CODE_ALPHABET.length)];
  }
  return code;
}

/**
 * Normalises what a person typed or pasted to a code: drops spaces and dashes
 * and upper-cases the rest. Returns null if what is left cannot be a code.
 */
export function normalizeRoomCode(input: string): string | null {
  const code = input.replace(/[\s-]/g, "").toUpperCase();
  return VALID_CODE.test(code) ? code : null;
}
