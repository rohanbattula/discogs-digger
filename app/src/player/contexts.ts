import { createContext, useContext } from 'react';
import type { Listing, QueueItem } from '../model/types';
import { initialPlayerState, type PlayerState } from './reducer';

export interface PlayerContextState extends PlayerState {
  current: QueueItem | null;
  /** Skim: start each track at this percent of its length. */
  skimStartPercent: number;
  /** Skim: move on after this many seconds. */
  skimAdvanceSeconds: number;
}

export const PlayerStateContext = createContext<PlayerContextState>({
  ...initialPlayerState,
  current: null,
  skimStartPercent: 30,
  skimAdvanceSeconds: 20,
});

export interface PlayOptions {
  shuffle?: boolean;
  /** Key of the item to start on; defaults to the first. */
  startKey?: string;
  /** Where the queue comes from (a dig name or a seller), shown on Now Playing and Queue. */
  source?: string;
}

export interface VideoFrame {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Stable: the functions never change, so command-only components don't re-render. */
export interface PlayerActions {
  /** Returns the new queue's id, for appendQueue. */
  playQueue(items: QueueItem[], options?: PlayOptions): number;
  /** Adds items to the end of the queue that is playing (no-op when nothing is queued). */
  /** Adds items at the end; with `queue`, only if that queue is still the one playing. */
  appendQueue(items: QueueItem[], queue?: number): void;
  /** All videos of one listing, in order. */
  playListing(listing: Listing): void;
  /** One listing's videos, starting at the given video. */
  playVideo(listing: Listing, videoId: string): void;
  play(): void;
  pause(): void;
  toggle(): void;
  next(): void;
  nextRelease(): void;
  previous(): void;
  seek(seconds: number): void;
  jumpTo(key: string): void;
  remove(key: string): void;
  setShuffle(on: boolean): void;
  setSkim(on: boolean): void;
  /** Repeat the whole queue when it ends. */
  setRepeat(on: boolean): void;
  /** Drops every queued item of one release (Pass); moves on if it is playing. */
  removeRelease(releaseId: number): void;
  /** Drops every queued item of one listing (Queue's remove on a record). */
  removeListing(listingId: number): void;
  /** Moves an up-next record: indexes count records after the current one. */
  moveRecord(from: number, to: number): void;
  setVideoMode(on: boolean): void;
  /** Where the live video sits on screen (window coordinates), or null to hide it. */
  setVideoFrame(frame: VideoFrame | null): void;
  stop(): void;
  /** Current time in seconds; the scrub bar polls this. */
  getPosition(): Promise<number>;
  getDuration(): Promise<number>;
}

const missing = () => {
  throw new Error('PlayerProvider is missing');
};

export const PlayerActionsContext = createContext<PlayerActions>({
  playQueue: missing,
  appendQueue: missing,
  playListing: missing,
  playVideo: missing,
  play: missing,
  pause: missing,
  toggle: missing,
  next: missing,
  nextRelease: missing,
  previous: missing,
  seek: missing,
  jumpTo: missing,
  remove: missing,
  setShuffle: missing,
  setSkim: missing,
  setRepeat: missing,
  removeRelease: missing,
  removeListing: missing,
  moveRecord: missing,
  setVideoMode: missing,
  setVideoFrame: missing,
  stop: missing,
  getPosition: missing,
  getDuration: missing,
});

export const VideoFrameContext = createContext<VideoFrame | null>(null);

export type SkipReason = 'unavailable';

/** Callbacks wave 2 wires to storage (Heard markers, no-audio) and the toast. */
export interface PlayerEvents {
  onUnplayable?(listingId: number, videoId: string): void;
  onPlayed?(listingId: number, videoId: string): void;
  onSkipped?(reason: SkipReason): void;
}

/** Like == add to Crate (DECISIONS). No-ops until wave 2 provides real ones. */
export interface TriageHandlers {
  like(listingId: number): void;
  pass(releaseId: number): void;
  buy(listingId: number): void;
  isLiked(listingId: number): boolean;
}

export const noopTriage: TriageHandlers = {
  like: () => {},
  pass: () => {},
  buy: () => {},
  isLiked: () => false,
};

export const TriageContext = createContext<TriageHandlers>(noopTriage);

export const usePlayerState = () => useContext(PlayerStateContext);
export const usePlayerActions = () => useContext(PlayerActionsContext);
export const useTriage = () => useContext(TriageContext);

/** Changes only when the playing listing does, so rows that highlight it don't re-render on play/pause. */
export const CurrentListingIdContext = createContext<number | null>(null);
/** Changes only when the playing track does. */
export const CurrentKeyContext = createContext<string | null>(null);
/** True while the queue has a current item (the mini-player is due). */
export const HasCurrentContext = createContext(false);
/** YouTube id of the next video once its player has it buffered, else null. */
export const PreloadedContext = createContext<string | null>(null);

/**
 * The listing that is playing, for rows that highlight it. Screens use this
 * rather than usePlayerState so they re-render only when the track's listing
 * changes, not on every play/pause/loading flip (NFR-4, NFR-7).
 */
export const useCurrentListingId = (): number | null => useContext(CurrentListingIdContext);
export const useCurrentKey = (): string | null => useContext(CurrentKeyContext);
export const useHasCurrent = (): boolean => useContext(HasCurrentContext);
export const usePreloadedVideoId = (): string | null => useContext(PreloadedContext);
