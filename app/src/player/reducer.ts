import type { QueueItem } from '../model/types';
import {
  buildQueue,
  indexOfKey,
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
  /** Bumped on each (re)start of the current item, so a repeat of the same video restarts. */
  startCount: number;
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
  startCount: 0,
};

export type PlayerAction =
  | { type: 'load'; items: QueueItem[]; startKey?: string; shuffle: boolean; rng?: () => number }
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
  | { type: 'clear' };

function moveTo(s: PlayerState, index: number): PlayerState {
  return { ...s, index, playing: true, loading: true, startCount: s.startCount + 1 };
}

export function playerReducer(s: PlayerState, a: PlayerAction): PlayerState {
  switch (a.type) {
    case 'load': {
      if (a.items.length === 0) return { ...initialPlayerState, videoMode: s.videoMode, skim: s.skim, shuffle: a.shuffle };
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
        playing: true,
        loading: true,
        startCount: s.startCount + 1,
      };
    }
    case 'jump': {
      const i = indexOfKey(s.items, a.key);
      return i < 0 ? s : moveTo(s, i);
    }
    case 'goto':
      return a.index >= 0 && a.index < s.items.length ? moveTo(s, a.index) : s;
    case 'next': {
      const n = nextIndex(s.items, s.index);
      // At the end the queue stops on the last item.
      return n === null ? { ...s, playing: false, loading: false } : moveTo(s, n);
    }
    case 'nextRelease': {
      const n = nextReleaseIndex(s.items, s.index);
      return n === null ? { ...s, playing: false, loading: false } : moveTo(s, n);
    }
    case 'restart':
      return s.index < 0 ? s : { ...s, playing: true, startCount: s.startCount + 1 };
    case 'remove': {
      if (indexOfKey(s.items, a.key) < 0) return s;
      const wasCurrent = s.items[s.index]?.key === a.key;
      const r = removeItem(s.items, s.index, a.key);
      const original = s.original.filter((i) => i.key !== a.key);
      if (r.index < 0) return { ...s, items: [], original: [], index: -1, playing: false, loading: false };
      // Removing the last item while it plays leaves nothing after it.
      const ranOut = wasCurrent && r.index === s.index - 1 && s.index >= r.items.length;
      if (ranOut) return { ...s, items: r.items, original, index: r.index, playing: false, loading: false };
      return {
        ...s,
        items: r.items,
        original,
        index: r.index,
        ...(wasCurrent ? { loading: s.playing, startCount: s.startCount + 1 } : {}),
      };
    }
    case 'play':
      return s.index < 0 ? s : { ...s, playing: true };
    case 'pause':
      return { ...s, playing: false };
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
    case 'clear':
      return { ...initialPlayerState, videoMode: s.videoMode, skim: s.skim, shuffle: s.shuffle };
  }
}
