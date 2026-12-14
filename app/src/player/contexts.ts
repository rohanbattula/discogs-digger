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
}

export interface VideoFrame {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Stable: the functions never change, so command-only components don't re-render. */
export interface PlayerActions {
  playQueue(items: QueueItem[], options?: PlayOptions): void;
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

/**
 * The listing that is playing, for rows that highlight it. Screens should use
 * this rather than usePlayerState so they re-render only when the track's
 * listing changes, not on every play/pause/loading flip (NFR-4, NFR-7).
 * Wave 3 contract: the player worker may back this with its own context.
 */
export const useCurrentListingId = (): number | null => usePlayerState().current?.listingId ?? null;
