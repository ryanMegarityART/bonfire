import { sameTrack, type Track } from "./track";

/** A guest's vote on a song: up or down. No vote is simply absent. */
export type Vote = 1 | -1;

/** A song in the party, with who added it and everyone's votes. */
export interface QueueItem {
  /** Unique per addition: the same song added again later is a new item. */
  id: string;
  track: Track;
  /** Member id of whoever added it. */
  addedBy: string;
  /** One vote per member id. */
  votes: Record<string, Vote>;
}

/** Up votes minus down votes. */
export function scoreOf(item: QueueItem): number {
  return Object.values(item.votes).reduce<number>((sum, v) => sum + v, 0);
}

/**
 * The play order: highest score first, then oldest first. `queue` must be in the order songs were
 * added; the sort is stable, so ties keep it.
 */
export function inPlayOrder(queue: readonly QueueItem[]): QueueItem[] {
  return [...queue].sort((a, b) => scoreOf(b) - scoreOf(a));
}

/** `item` with `memberId`'s vote set, or taken back with 0. */
export function withVote(
  item: QueueItem,
  memberId: string,
  vote: Vote | 0,
): QueueItem {
  const votes = { ...item.votes };
  if (vote === 0) delete votes[memberId];
  else votes[memberId] = vote;
  return { ...item, votes };
}

/** How many songs `memberId` has waiting. */
export function waitingCount(
  queue: readonly QueueItem[],
  memberId: string,
): number {
  return queue.filter((item) => item.addedBy === memberId).length;
}

/** Whether `track` is among `items`. */
export function hasTrack(
  items: readonly QueueItem[],
  track: Pick<Track, "provider" | "id">,
): boolean {
  return items.some((item) => sameTrack(item.track, track));
}
