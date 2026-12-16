import type { Listing, QueueItem } from '../model/types';

/** One item per video of the listing, in order (FR-5.3). Empty without videos. */
export function listingToQueueItems(listing: Listing): QueueItem[] {
  const videos = listing.release?.videos ?? [];
  return videos.map((video, trackIndex) => ({
    key: `${listing.id}:${video.id}`,
    listingId: listing.id,
    releaseId: listing.releaseId,
    seller: listing.seller,
    artist: listing.artist,
    title: listing.title,
    thumb: listing.thumb,
    video,
    trackIndex,
    trackCount: videos.length,
    price: listing.price,
    currency: listing.currency,
    mediaCondition: listing.mediaCondition,
    sleeveCondition: listing.sleeveCondition,
  }));
}

/** Listings in order, skipping ones with no audio (FR-5.2). */
export function listingsToQueue(listings: Listing[]): QueueItem[] {
  return listings.filter((l) => !l.noAudio).flatMap(listingToQueueItems);
}

/** Groups consecutive items of one listing (one record each). */
export function groupByListing(items: QueueItem[]): QueueItem[][] {
  const groups: QueueItem[][] = [];
  for (const item of items) {
    const last = groups[groups.length - 1];
    if (last && last[0].listingId === item.listingId) last.push(item);
    else groups.push([item]);
  }
  return groups;
}

/** Fisher-Yates over whole releases, so a release's tracks stay together. */
export function shuffleByRelease(items: QueueItem[], rng: () => number = Math.random): QueueItem[] {
  const groups = groupByListing(items);
  for (let i = groups.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [groups[i], groups[j]] = [groups[j], groups[i]];
  }
  return groups.flat();
}

/** Play order for a fresh queue. */
export function buildQueue(items: QueueItem[], shuffle: boolean, rng?: () => number): QueueItem[] {
  return shuffle ? shuffleByRelease(items, rng) : items.slice();
}

/**
 * Turns shuffle on or off mid-queue. What has played and the rest of the
 * current record stay put; only what comes after the record is reordered.
 * Switching off restores the original order for what's left.
 */
export function reorderUpcoming(
  items: QueueItem[],
  index: number,
  original: QueueItem[],
  shuffle: boolean,
  rng?: () => number,
): QueueItem[] {
  if (items.length === 0) return items;
  const end = afterCurrentRecord(items, index);
  const head = items.slice(0, end);
  const tail = items.slice(end);
  if (shuffle) return [...head, ...shuffleByRelease(tail, rng)];
  const left = new Set(tail.map((t) => t.key));
  return [...head, ...original.filter((o) => left.has(o.key))];
}

/** Index of the first item after the current record. */
export function afterCurrentRecord(items: QueueItem[], index: number): number {
  const cur = items[index];
  if (!cur) return items.length;
  let end = index + 1;
  while (end < items.length && items[end].listingId === cur.listingId) end++;
  return end;
}

/** Moves one up-next record (indexes count records after the current one). */
export function moveRecord(items: QueueItem[], index: number, from: number, to: number): QueueItem[] {
  const end = afterCurrentRecord(items, index);
  const groups = groupByListing(items.slice(end));
  if (from === to || from < 0 || to < 0 || from >= groups.length || to >= groups.length) return items;
  const [moved] = groups.splice(from, 1);
  groups.splice(to, 0, moved);
  return [...items.slice(0, end), ...groups.flat()];
}

export function nextIndex(items: QueueItem[], index: number): number | null {
  return index + 1 < items.length ? index + 1 : null;
}

/** First item of the next record, or null at the end (FR-5.4). */
export function nextReleaseIndex(items: QueueItem[], index: number): number | null {
  const cur = items[index];
  if (!cur) return null;
  for (let i = index + 1; i < items.length; i++) {
    if (items[i].listingId !== cur.listingId) return i;
  }
  return null;
}

export const RESTART_AFTER_SECONDS = 3;

export type PreviousResult = { type: 'restart' } | { type: 'index'; index: number };

/** Restarts the track when more than 3 s in, otherwise steps back one. */
export function previousAction(index: number, positionSeconds: number): PreviousResult {
  if (positionSeconds > RESTART_AFTER_SECONDS || index <= 0) return { type: 'restart' };
  return { type: 'index', index: index - 1 };
}

export function indexOfKey(items: QueueItem[], key: string): number {
  return items.findIndex((i) => i.key === key);
}

/**
 * Drops one unplayable item. The index then points at what followed it, or
 * is clamped when it was last; `index` is -1 when the queue is now empty.
 */
export function removeItem(items: QueueItem[], index: number, key: string): { items: QueueItem[]; index: number } {
  const at = indexOfKey(items, key);
  if (at < 0) return { items, index };
  const next = items.filter((i) => i.key !== key);
  if (next.length === 0) return { items: next, index: -1 };
  let idx = index;
  if (at < index) idx = index - 1;
  return { items: next, index: Math.min(idx, next.length - 1) };
}

/** Records that still have a playable item after `index`; used for counts. */
export function releaseCount(items: QueueItem[]): number {
  return groupByListing(items).length;
}

/** Where a skimmed track starts, in whole seconds. */
export function skimStartSeconds(durationSeconds: number, startPercent: number): number {
  if (!(durationSeconds > 0)) return 0;
  return Math.floor((durationSeconds * Math.min(100, Math.max(0, startPercent))) / 100);
}

/** 3:07 style; negative or NaN gives 0:00. */
export function formatTime(seconds: number): string {
  const s = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** A video that hasn't started after this long is skipped (FR-5.8). */
export const STALL_MS = 15000;
/**
 * FR-5.11: away with background play, a video that hasn't started and that
 * the player hasn't answered is given less time: nothing plays meanwhile,
 * and a silent app is soon suspended.
 */
export const STALL_AWAY_MS = 5000;

/**
 * How much longer a loading video gets before it is skipped. A track that
 * played and is buffering again keeps the long wait, and so does a load the
 * player has answered (away, a throttled page can take several seconds).
 */
export function stallWait(load: {
  away: boolean;
  started: boolean;
  answered: boolean;
  loadingForMs: number;
}): number {
  const short = load.away && !load.started && !load.answered;
  return Math.max(0, (short ? STALL_AWAY_MS : STALL_MS) - load.loadingForMs);
}
