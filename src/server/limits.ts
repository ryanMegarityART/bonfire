import { ApiError } from "./errors";
import type { UsageStore } from "./usage-store";

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** At most `limit` uses per `windowMs`, which starts at the first use. */
export interface Limit {
  limit: number;
  windowMs: number;
}

/**
 * New parties per address. Mobile networks put many people behind one address, so an hour leaves room for
 * neighbours; the day keeps one address from holding a large share of all parties.
 */
export const CREATE_LIMITS = {
  hour: { limit: 20, windowMs: HOUR },
  day: { limit: 60, windowMs: DAY },
} as const satisfies Record<string, Limit>;

/**
 * New guests per party and address. A whole party may arrive at once from one Wi-Fi (`arrival`); after that
 * they come in at a walking pace (`later`), so one address cannot quickly take every seat.
 */
export const JOIN_LIMITS = {
  arrival: { limit: 60, windowMs: DAY },
  later: { limit: 10, windowMs: 10 * MINUTE },
} as const satisfies Record<string, Limit>;

/**
 * Wrong typed TV codes: six digits are only safe if guessing them is slow. Others share `address` and
 * `everyone`, so they do not refuse a host by themselves: once either is used up, a party still has
 * `reserved.party` wrong codes, as long as the parties started from the same address have not used
 * `reserved.creator` between them. Nothing typed gets past `ceiling`. A phone that scans the TV's QR code
 * brings a key nobody can guess, so none of this applies to it and a host always has that way.
 */
export const LINK_LIMITS = {
  party: { limit: 10, windowMs: DAY },
  reserved: { party: 3, creator: { limit: 6, windowMs: DAY } },
  address: { limit: 20, windowMs: HOUR },
  everyone: { limit: 300, windowMs: HOUR },
  ceiling: { limit: 2000, windowMs: HOUR },
} as const;

/** Codes with no party, per address. The code is a party's only secret, so guessing has to be slow. */
export const MISS_LIMIT: Limit = { limit: 60, windowMs: 10 * MINUTE };

/** New TV codes per address: a TV asks for one every 10 minutes, so this leaves room for many of them. */
export const PAIR_LIMIT: Limit = { limit: 60, windowMs: 10 * MINUTE };

/** Takes back a use that came to nothing. Never throws: a use that stays counted does little harm. */
export type Refund = () => Promise<void>;

/**
 * The abuse limits that must hold across servers, counted in the UsageStore. `address` is always the hashed
 * client address, null when it is not limited (local development). Each throws ApiError "slow-down", with a
 * message that says what to do next, when its limit is reached.
 */
export interface AbuseLimits {
  /** Counts a new party; refund it when none was started. */
  create(address: string | null): Promise<Refund>;
  /** Counts a newcomer to party `code`; refund it when they did not get in. */
  join(code: string, address: string | null): Promise<Refund>;
  /**
   * Counts a typed TV code from the host of party `code`, which was started from the (hashed) address
   * `creator`; refund it unless the code was wrong.
   */
  link(
    code: string,
    address: string | null,
    creator: string | null,
  ): Promise<Refund>;
  /** Counts a new TV code. */
  pair(address: string | null): Promise<void>;
  /** Refuses an address that has asked for too many parties that do not exist; counts nothing. */
  checkMisses(address: string | null): Promise<void>;
  /** Counts a request for a party that does not exist. */
  miss(address: string | null): Promise<void>;
}

const slowDown = (message: string) => new ApiError(429, "slow-down", message);

const tooManyMisses = () =>
  slowDown(
    "Too many wrong party codes from this network. Check the code on the big screen and try again in 10 minutes, or switch between Wi-Fi and mobile data.",
  );

/** Builds the limits on top of `usage`. */
export function createAbuseLimits(deps: {
  usage: UsageStore;
  now: () => number;
}): AbuseLimits {
  const { usage, now } = deps;

  const take = (key: string, { limit, windowMs }: Limit) => {
    const at = now();
    return usage.take(key, limit, new Date(at), new Date(at + windowMs));
  };

  const refundOf =
    (...keys: string[]): Refund =>
    async () => {
      for (const key of keys)
        try {
          await usage.giveBack(key);
        } catch (error) {
          console.error("could not give back a counted use:", error);
        }
    };

  return {
    async create(address) {
      if (address === null) return async () => {};
      const hour = `create:${address}`;
      const day = `create-day:${address}`;
      if (!(await take(hour, CREATE_LIMITS.hour)))
        throw slowDown(
          "A lot of parties have been started from this network. Try again in an hour, or switch between Wi-Fi and mobile data.",
        );
      if (!(await take(day, CREATE_LIMITS.day))) {
        await refundOf(hour)();
        throw slowDown(
          "A lot of parties have been started from this network today. Try again tomorrow, or switch between Wi-Fi and mobile data.",
        );
      }
      return refundOf(hour, day);
    },

    async join(code, address) {
      if (address === null) return async () => {};
      for (const [name, limit] of Object.entries(JOIN_LIMITS)) {
        const key = `join:${code}:${name}:${address}`;
        if (await take(key, limit)) return refundOf(key);
      }
      throw slowDown(
        "A lot of people have just joined from this network. Try again in 10 minutes, or switch between Wi-Fi and mobile data.",
      );
    },

    async link(code, address, creator) {
      const party = `link:party:${code}`;
      const taken: string[] = [];
      const allows = async (key: string, limit: Limit) => {
        const allowed = await take(key, limit);
        if (allowed) taken.push(key);
        return allowed;
      };

      const withinCeiling = await allows("link:ceiling", LINK_LIMITS.ceiling);
      let crowded = !(await allows("link:everyone", LINK_LIMITS.everyone));
      if (
        address !== null &&
        !(await allows(`link:address:${address}`, LINK_LIMITS.address))
      )
        crowded = true;
      const { limit, windowMs } = LINK_LIMITS.party;
      const { reserved } = LINK_LIMITS;
      if (
        withinCeiling &&
        (await allows(party, {
          limit: crowded ? reserved.party : limit,
          windowMs,
        })) &&
        (!crowded ||
          creator === null ||
          (await allows(`link:reserved:${creator}`, reserved.creator)))
      )
        return refundOf(...taken);

      // Refused before the code was looked at, so it uses up nothing.
      await refundOf(...taken)();
      // The party's own tries, and those kept for its address, last a day, whatever the shared limits do.
      const at = new Date(now());
      const usedUpToday =
        (await usage.usedUp(party, limit, at)) ||
        (crowded &&
          creator !== null &&
          (await usage.usedUp(
            `link:reserved:${creator}`,
            reserved.creator.limit,
            at,
          )));
      throw slowDown(
        `There have been too many wrong TV codes. Scan the QR code on the TV with this phone's camera instead, or type a code again ${usedUpToday ? "tomorrow" : "in an hour"}.`,
      );
    },

    async pair(address) {
      if (address !== null && !(await take(`pair:${address}`, PAIR_LIMIT)))
        throw slowDown(
          "A lot of TV codes have been asked for from this network. Try again in 10 minutes.",
        );
    },

    async checkMisses(address) {
      if (
        address !== null &&
        (await usage.usedUp(
          `miss:${address}`,
          MISS_LIMIT.limit,
          new Date(now()),
        ))
      )
        throw tooManyMisses();
    },

    async miss(address) {
      // Taken, not only checked before: requests sent at the same moment still meet the limit.
      if (address !== null && !(await take(`miss:${address}`, MISS_LIMIT)))
        throw tooManyMisses();
    },
  };
}
