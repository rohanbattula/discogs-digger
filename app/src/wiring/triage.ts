import type { Store } from '../db/store';
import type { ListingStatus } from '../model/types';
import type { PlayerEvents, TriageHandlers } from '../player/contexts';

type TriageStore = Pick<
  Store,
  'getListings' | 'addToCrate' | 'removeFromCrate' | 'addPassed' | 'removePassed' | 'addHeard' | 'setNoAudio'
>;

export interface TriageDeps {
  store: TriageStore;
  /** Listing ids in the Crate. Owned by the caller, who keeps it in step with the store. */
  liked: Set<number>;
  /** Lazy status check (DECISIONS, Seller refresh step 3); null when none is due. */
  checkStatus(listingId: number): Promise<ListingStatus | null>;
  openBuy(listingId: number): void;
  /** Skip past the release if it is the one playing. */
  skipRelease(releaseId: number): void;
  toast(text: string, action?: { label: string; onPress: () => void }): void;
  haptic(): void;
  now?: () => Date;
}

export const SOLD_TEXT: Record<'sold' | 'removed', string> = {
  sold: 'Sold: no longer for sale',
  removed: 'Removed: no longer for sale',
};

/**
 * Like toggles the Crate (Like == Add to Crate), Pass hides the release at
 * every seller, Buy checks the listing is still for sale first. Updates are
 * optimistic: `liked` changes before the store write finishes (NFR-8.3).
 */
export function createTriage(deps: TriageDeps): TriageHandlers {
  const now = deps.now ?? (() => new Date());
  return {
    isLiked: (listingId) => deps.liked.has(listingId),

    like(listingId) {
      deps.haptic();
      if (deps.liked.has(listingId)) {
        deps.liked.delete(listingId);
        void deps.store.removeFromCrate(listingId).catch(() => deps.liked.add(listingId));
        return;
      }
      deps.liked.add(listingId);
      void (async () => {
        try {
          const listing = (await deps.store.getListings([listingId])).get(listingId);
          if (!listing) throw new Error('listing not stored');
          await deps.store.addToCrate(listing, now().toISOString());
        } catch {
          deps.liked.delete(listingId);
          deps.toast("Couldn't add to Crate");
        }
      })();
    },

    pass(releaseId) {
      deps.haptic();
      void deps.store.addPassed(releaseId, now().toISOString());
      deps.toast('Passed', { label: 'Undo', onPress: () => void deps.store.removePassed(releaseId) });
      deps.skipRelease(releaseId);
    },

    buy(listingId) {
      void (async () => {
        let status: ListingStatus | null = null;
        try {
          status = await deps.checkStatus(listingId);
        } catch {
          // Offline or rate limited: the Discogs page will say if it is gone.
        }
        if (status === 'sold' || status === 'removed') deps.toast(SOLD_TEXT[status]);
        else deps.openBuy(listingId);
      })();
    },
  };
}

export interface EventsDeps {
  store: TriageStore;
  toast(text: string): void;
  now?: () => Date;
}

/**
 * Heard markers (FR-5.7) and no-audio marking (FR-5.8): a listing is marked
 * once every one of its videos has failed in this session.
 */
export function createPlayerEvents(deps: EventsDeps): PlayerEvents {
  const now = deps.now ?? (() => new Date());
  const failed = new Map<number, Set<string>>();
  return {
    onPlayed(listingId, videoId) {
      void deps.store.addHeard(listingId, videoId, now().toISOString());
    },
    onUnplayable(listingId, videoId) {
      const set = failed.get(listingId) ?? new Set<string>();
      set.add(videoId);
      failed.set(listingId, set);
      void (async () => {
        const listing = (await deps.store.getListings([listingId])).get(listingId);
        const videos = listing?.release?.videos ?? [];
        if (videos.length > 0 && videos.every((v) => set.has(v.id))) await deps.store.setNoAudio(listingId, true);
      })().catch(() => {});
    },
    onSkipped: () => deps.toast('Skipped: video unavailable'),
  };
}
