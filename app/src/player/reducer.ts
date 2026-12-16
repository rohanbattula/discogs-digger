import type { QueueItem } from '../model/types';
import {
  buildQueue,
  indexOfKey,
  moveRecord,
  nextIndex,
  nextReleaseIndex,
  removeItem,
  reorderUpcoming,
} from './queue';

export interface PlayerState {
  /** Items in play order. */
  items: QueueItem[];
  /** The queue as first built, so turning shuffle off can restore it. */
  original: QueueItem[];
  /** Index of the current item, -1 when the queue is empty. */
  index: number;
  /** Intent: the user wants sound. */
  playing: boolean;
  /** The current video hasn't started yet (FR-8.7). */
  loading: boolean;
  videoMode: boolean;
  shuffle: boolean;
  skim: boolean;
  /** Start over when the queue ends. */
  repeat: boolean;
  /** Where the queue came from (a dig name or seller), if the caller said. */
  source: string | null;
  /**
   * The load token: bumped whenever the current item (re)starts or changes,
   * never reset. Anything tied to one load (a player event, a timer, a poll)
   * carries it and is dropped once it is no longer current (`forLoad`).
   */
  startCount: number;
  /** Which queue this is (from playQueue), so late additions to an older one are dropped. */
  queue: number;
  /** The queue ran out (stopped after its last item); items added now play. */
  atEnd: boolean;
}

export const initialPlayerState: PlayerState = {
  items: [],
  original: [],
  index: -1,
  playing: false,
  loading: false,
  videoMode: false,
  shuffle: false,
  skim: false,
  repeat: false,
  source: null,
  startCount: 0,
  queue: 0,
  atEnd: false,
};

export type PlayerAction =
  | {
      type: 'load';
      items: QueueItem[];
      startKey?: string;
      shuffle: boolean;
      /** Start this queue with skim on (Settings: skim by default). */
      skim?: boolean;
      source?: string;
      /** Identity of this queue (playQueue's return value). */
      queue?: number;
      rng?: () => number;
    }
  /** Adds items at the end, only if `queue` (when given) is still the one playing. */
  | { type: 'append'; items: QueueItem[]; queue?: number }
  /** Applies `action` only while load `load` is current. */
  | { type: 'forLoad'; load: number; action: PlayerAction }
  | { type: 'jump'; key: string }
  | { type: 'next' }
  | { type: 'nextRelease' }
  | { type: 'goto'; index: number }
  | { type: 'restart' }
  | { type: 'remove'; key: string }
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'started' }
  | { type: 'buffering' }
  | { type: 'videoMode'; on: boolean }
  | { type: 'shuffle'; on: boolean; rng?: () => number }
  | { type: 'skim'; on: boolean }
  | { type: 'repeat'; on: boolean }
  | { type: 'removeRelease'; releaseId: number }
  | { type: 'removeListing'; listingId: number }
  | { type: 'moveRecord'; from: number; to: number }
  | { type: 'clear' };

function moveTo(s: PlayerState, index: number): PlayerState {
  return { ...s, index, playing: true, loading: true, atEnd: false, startCount: s.startCount + 1 };
}

/** Stops on `index` (nothing to play after it); a change of item is a new load. */
function stopOn(s: PlayerState, items: QueueItem[], original: QueueItem[], index: number): PlayerState {
  const changed = s.items[s.index]?.key !== items[index]?.key;
  return {
    ...s,
    items,
    original,
    index,
    playing: false,
    loading: false,
    atEnd: true,
    startCount: changed ? s.startCount + 1 : s.startCount,
  };
}

/** The queue is empty; the token moves on so nothing from before applies. */
function emptied(s: PlayerState): PlayerState {
  return { ...s, items: [], original: [], index: -1, playing: false, loading: false, atEnd: false, startCount: s.startCount + 1 };
}

/** Drops every item matching `drop`; the current one is replaced by what follows it. */
function dropWhere(s: PlayerState, drop: (i: QueueItem) => boolean): PlayerState {
  const kept = s.items.filter((i) => !drop(i));
  if (kept.length === s.items.length) return s;
  const original = s.original.filter((i) => !drop(i));
  if (kept.length === 0) return emptied(s);
  const cur = s.items[s.index];
  if (cur && !drop(cur)) return { ...s, items: kept, original, index: kept.indexOf(cur) };
  let before = 0;
  for (let i = 0; i < s.index; i++) if (!drop(s.items[i])) before++;
  // Nothing follows: stop on the last item that is left.
  if (before >= kept.length) return stopOn(s, kept, original, kept.length - 1);
  return { ...s, items: kept, original, index: before, loading: s.playing, startCount: s.startCount + 1 };
}

/** The end of the queue: wrap to the start with repeat on, otherwise stop. */
function atEnd(s: PlayerState): PlayerState {
  return s.repeat && s.items.length > 0 ? moveTo(s, 0) : { ...s, playing: false, loading: false, atEnd: true };
}

export function playerReducer(s: PlayerState, a: PlayerAction): PlayerState {
  switch (a.type) {
    case 'load': {
      if (a.items.length === 0) {
        return {
          ...initialPlayerState,
          videoMode: s.videoMode,
          skim: s.skim,
          repeat: s.repeat,
          shuffle: a.shuffle,
          queue: a.queue ?? s.queue + 1,
          startCount: s.startCount + 1,
        };
      }
      let order = a.items;
      let index = 0;
      if (a.shuffle) {
        // The chosen item (or the first) leads; the rest of the records shuffle.
        const start = a.startKey ? indexOfKey(a.items, a.startKey) : 0;
        const first = a.items[Math.max(0, start)];
        const same = a.items.filter((i) => i.listingId === first.listingId);
        const rest = a.items.filter((i) => i.listingId !== first.listingId);
        order = [...same, ...buildQueue(rest, true, a.rng)];
        index = same.indexOf(first);
      } else if (a.startKey) {
        index = Math.max(0, indexOfKey(a.items, a.startKey));
      }
      return {
        ...s,
        items: order,
        original: a.items,
        index,
        shuffle: a.shuffle,
        skim: a.skim ? true : s.skim,
        source: a.source ?? null,
        playing: true,
        loading: true,
        atEnd: false,
        queue: a.queue ?? s.queue + 1,
        startCount: s.startCount + 1,
      };
    }
    case 'append': {
      if (a.queue !== undefined && a.queue !== s.queue) return s;
      const have = new Set(s.items.map((i) => i.key));
      const add = a.items.filter((i) => !have.has(i.key));
      if (s.index < 0 || add.length === 0) return s;
      const grown = { ...s, items: [...s.items, ...add], original: [...s.original, ...add] };
      // Skipped past what had arrived: carry on with the first new item.
      return s.atEnd ? moveTo(grown, s.items.length) : grown;
    }
    case 'forLoad':
      return a.load === s.startCount ? playerReducer(s, a.action) : s;
    case 'jump': {
      const i = indexOfKey(s.items, a.key);
      return i < 0 ? s : moveTo(s, i);
    }
    case 'goto':
      return a.index >= 0 && a.index < s.items.length ? moveTo(s, a.index) : s;
    case 'next': {
      const n = nextIndex(s.items, s.index);
      // At the end the queue stops on the last item.
      return n === null ? atEnd(s) : moveTo(s, n);
    }
    case 'nextRelease': {
      const n = nextReleaseIndex(s.items, s.index);
      return n === null ? atEnd(s) : moveTo(s, n);
    }
    case 'restart':
      return s.index < 0 ? s : { ...s, playing: true, atEnd: false, startCount: s.startCount + 1 };
    case 'remove': {
      if (indexOfKey(s.items, a.key) < 0) return s;
      const wasCurrent = s.items[s.index]?.key === a.key;
      const r = removeItem(s.items, s.index, a.key);
      const original = s.original.filter((i) => i.key !== a.key);
      if (r.index < 0) return emptied(s);
      // Removing the last item while it plays leaves nothing after it.
      const ranOut = wasCurrent && r.index === s.index - 1 && s.index >= r.items.length;
      if (ranOut) return stopOn(s, r.items, original, r.index);
      return {
        ...s,
        items: r.items,
        original,
        index: r.index,
        ...(wasCurrent ? { loading: s.playing, startCount: s.startCount + 1 } : {}),
      };
    }
    case 'play':
      return s.index < 0 ? s : { ...s, playing: true, atEnd: false };
    case 'pause':
      return { ...s, playing: false, atEnd: false };
    case 'started':
      return s.loading ? { ...s, loading: false } : s;
    case 'buffering':
      return s.playing && !s.loading ? { ...s, loading: true } : s;
    case 'videoMode':
      return { ...s, videoMode: a.on };
    case 'shuffle': {
      if (a.on === s.shuffle) return s;
      return {
        ...s,
        shuffle: a.on,
        items: s.index < 0 ? s.items : reorderUpcoming(s.items, s.index, s.original, a.on, a.rng),
      };
    }
    case 'skim':
      return { ...s, skim: a.on };
    case 'repeat':
      return { ...s, repeat: a.on };
    case 'removeRelease':
      return dropWhere(s, (i) => i.releaseId === a.releaseId);
    case 'removeListing':
      return dropWhere(s, (i) => i.listingId === a.listingId);
    case 'moveRecord':
      return s.index < 0 ? s : { ...s, items: moveRecord(s.items, s.index, a.from, a.to) };
    case 'clear':
      return {
        ...initialPlayerState,
        videoMode: s.videoMode,
        skim: s.skim,
        repeat: s.repeat,
        shuffle: s.shuffle,
        queue: s.queue,
        startCount: s.startCount + 1,
      };
  }
}
