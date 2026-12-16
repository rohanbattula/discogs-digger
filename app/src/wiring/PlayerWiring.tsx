import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { ReactNode, useEffect, useMemo, useState } from 'react';

import { useAuth } from '../auth/AuthContext';
import { markBuyTap, openListing } from '../browser/openListing';
import { PlayerProvider, useCurrentListingId, usePlayerActions } from '../player';
import { useData } from '../sellers/SellersContext';
import { useSettings } from '../settings/SettingsProvider';
import { checkIfGone } from '../sync/status';
import { useToast } from '../ui/ToastProvider';
import { LikedContext, LikedSet } from './liked';
import { createPlayerEvents, createTriage, SOLD_TEXT } from './triage';

type SkipRelease = (releaseId: number) => void;
interface SkipHolder {
  set(fn: SkipRelease): void;
  run: SkipRelease;
}

function createSkipHolder(): SkipHolder {
  let fn: SkipRelease = () => {};
  return {
    set: (next) => {
      fn = next;
    },
    run: (id) => fn(id),
  };
}

/** Lets the triage handlers, built outside the player, reach the player's actions. */
function PlayerBridge({ holder }: { holder: SkipHolder }) {
  const actions = usePlayerActions();
  const { store } = useData();
  const { client } = useAuth();
  const toast = useToast();
  const listingId = useCurrentListingId();

  useEffect(() => {
    holder.set((releaseId) => actions.removeRelease(releaseId));
  }, [holder, actions]);

  // When a record comes up, make sure it is still for sale; if not, say so and skip it.
  useEffect(() => {
    if (listingId === null) return;
    const abort = new AbortController();
    void checkIfGone(store, client, listingId, abort.signal)
      .then((status) => {
        if (abort.signal.aborted || (status !== 'sold' && status !== 'removed')) return;
        toast.show(SOLD_TEXT[status]);
        actions.removeListing(listingId);
      })
      .catch(() => {});
    return () => abort.abort();
  }, [listingId, store, client, toast, actions]);
  return null;
}

/**
 * Gives the player its Settings values, the skip toast (FR-8.12), the
 * triage handlers (Like, Pass, Buy) and the storage events (Heard, no audio).
 */
export function PlayerWiring({ children }: { children: ReactNode }) {
  const { settings } = useSettings();
  const { openListingsIn } = settings;
  const toast = useToast();
  const { store } = useData();
  const { client } = useAuth();
  const [liked] = useState(() => new LikedSet());
  const [skip] = useState(createSkipHolder);

  // `liked` mirrors the Crate so isLiked can answer synchronously.
  useEffect(() => {
    let alive = true;
    const load = () =>
      void store.listCrate().then((items) => {
        if (!alive) return;
        liked.replace(items.map((i) => i.listingId));
      });
    load();
    const unsub = store.subscribe('crate', load);
    return () => {
      alive = false;
      unsub();
    };
  }, [store, liked]);

  const triage = useMemo(
    () =>
      createTriage({
        store,
        liked,
        checkStatus: (id) => {
          markBuyTap(); // The status check is the first step of Buy.
          return checkIfGone(store, client, id);
        },
        openBuy: (id) => openListing(router, id, openListingsIn),
        skipRelease: (id) => skip.run(id),
        toast: (text, action) => toast.show(text, { action }),
        haptic: () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}),
      }),
    [store, client, liked, skip, toast, openListingsIn],
  );
  const events = useMemo(() => createPlayerEvents({ store, toast: (text) => toast.show(text) }), [store, toast]);

  return (
    <PlayerProvider
      triage={triage}
      events={events}
      skimStartPercent={settings.skimStartPercent}
      skimAdvanceSeconds={settings.skimSeconds}
      skimByDefault={settings.skimByDefault}
      keepAwake={settings.keepAwake}
      backgroundPlayback={settings.backgroundPlayback}
    >
      <LikedContext.Provider value={liked}>
        <PlayerBridge holder={skip} />
        {children}
      </LikedContext.Provider>
    </PlayerProvider>
  );
}
