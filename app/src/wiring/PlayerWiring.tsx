import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { ReactNode, useEffect, useMemo, useState } from 'react';

import { useAuth } from '../auth/AuthContext';
import { PlayerProvider, usePlayerActions, usePlayerState } from '../player';
import { useData } from '../sellers/SellersContext';
import { useSettings } from '../settings/SettingsProvider';
import { checkListingStatus } from '../sync/status';
import { useToast } from '../ui/ToastProvider';
import { createPlayerEvents, createTriage } from './triage';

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
  const { current } = usePlayerState();
  const releaseId = current?.releaseId ?? null;
  useEffect(() => {
    // Pass moves on only when the passed release is the one playing.
    holder.set((id) => {
      if (id === releaseId) actions.nextRelease();
    });
  }, [holder, actions, releaseId]);
  return null;
}

/**
 * Gives the player its Settings values, the skip toast (FR-8.12), the
 * triage handlers (Like, Pass, Buy) and the storage events (Heard, no audio).
 */
export function PlayerWiring({ children }: { children: ReactNode }) {
  const { settings } = useSettings();
  const toast = useToast();
  const { store } = useData();
  const { client } = useAuth();
  const [liked] = useState(() => new Set<number>());
  const [skip] = useState(createSkipHolder);

  // `liked` mirrors the Crate so isLiked can answer synchronously.
  useEffect(() => {
    let alive = true;
    const load = () =>
      void store.listCrate().then((items) => {
        if (!alive) return;
        liked.clear();
        for (const i of items) liked.add(i.listingId);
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
        checkStatus: (id) => checkListingStatus(store, client, id),
        openBuy: (id) => router.push({ pathname: '/buy/[listingId]', params: { listingId: String(id) } }),
        skipRelease: (id) => skip.run(id),
        toast: (text) => toast.show(text),
        haptic: () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}),
      }),
    [store, client, liked, skip, toast],
  );
  const events = useMemo(() => createPlayerEvents({ store, toast: (text) => toast.show(text) }), [store, toast]);

  return (
    <PlayerProvider
      triage={triage}
      events={events}
      skimStartPercent={settings.skimStartPercent}
      skimAdvanceSeconds={settings.skimSeconds}
    >
      <PlayerBridge holder={skip} />
      {children}
    </PlayerProvider>
  );
}
