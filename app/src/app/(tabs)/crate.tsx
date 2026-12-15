import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '../../components/Button';
import { CrateRow, GroupHeader } from '../../crate/CrateRows';
import { groupBySeller, isUnavailable, itemCountText, recent, subtotal } from '../../crate/group';
import { useCrateStatus } from '../../crate/useCrateStatus';
import type { CrateItem } from '../../db';
import { useFx } from '../../fx';
import type { Listing } from '../../model/types';
import { CompactTitleBar, useCollapsingTitle } from '../../ui/CollapsingTitle';
import { useRenderTiming } from '../../perf/useRenderTiming';
import { listingsToQueue, useMiniPlayerInset, usePlayerActions } from '../../player';
import { heardReleaseIdsFor } from '../../listings/format';
import { useCrate, useHeard } from '../../sellers/hooks';
import { useData } from '../../sellers/SellersContext';
import { Segmented } from '../../settings/SettingsParts';
import { colors, layout, spacing, type } from '../../theme/tokens';
import { EmptyState } from '../../ui/EmptyState';
import { RowSkeletons } from '../../ui/RowSkeleton';
import { useDelayedFlag } from '../../ui/useDelayedFlag';
import { useBuy } from '../../browser/useBuy';
import { usePrefetchRelease } from '../../ui/usePrefetchRelease';
import { InlineError } from '../../ui/InlineError';
import { useToast } from '../../ui/ToastProvider';

type Row =
  | { kind: 'header'; key: string; seller: string; items: CrateItem[] }
  | { kind: 'item'; key: string; item: CrateItem; showSeller: boolean };

const VIEWS = ['By seller', 'Recent'] as const;

export default function Crate() {
  useRenderTiming('Crate');
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const miniInset = useMiniPlayerInset();
  const { y, onScroll } = useCollapsingTitle();
  const { store } = useData();
  const { items, remove, add } = useCrate();
  const { currency, rates } = useFx();
  const actions = usePlayerActions();
  const buy = useBuy();
  const prefetch = usePrefetchRelease();
  const toast = useToast();
  const [view, setView] = useState<(typeof VIEWS)[number]>('By seller');
  const { found: status, failed: failedChecks, checking, retry: retryChecks } = useCrateStatus(items, true);
  // useCrate starts empty; wait for the first read so an empty Crate isn't flashed (FR-8.6).
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let alive = true;
    void store.listCrate().then(() => alive && setLoaded(true));
    return () => {
      alive = false;
    };
  }, [store]);
  const showSkeleton = useDelayedFlag(150, !loaded && items.length === 0);
  const heard = useHeard();
  const heardReleases = useMemo(
    () => heardReleaseIdsFor(items.map((i) => i.listing), heard.listingIds),
    [items, heard.listingIds],
  );

  const unavailable = useMemo(() => items.filter((i) => isUnavailable(i, status)), [items, status]);

  const rows = useMemo<Row[]>(() => {
    if (view === 'Recent') return recent(items).map((item) => ({ kind: 'item', key: String(item.listingId), item, showSeller: true }));
    return groupBySeller(items).flatMap((g) => [
      { kind: 'header' as const, key: `h:${g.seller}`, seller: g.seller, items: g.items },
      ...g.items.map((item) => ({ kind: 'item' as const, key: String(item.listingId), item, showSeller: false })),
    ]);
  }, [items, view]);

  /** Snapshots from when the records were crated, refreshed from the store where it knows more. */
  const play = useCallback(
    async (subset: CrateItem[]) => {
      const live = subset.filter((i) => !isUnavailable(i, status));
      const fresh = await store.getListings(live.map((i) => i.listingId));
      const listings: Listing[] = live.map((i) => {
        const f = fresh.get(i.listingId);
        return f && f.release ? f : i.listing;
      });
      const queue = listingsToQueue(listings);
      if (queue.length === 0) {
        toast.show('Nothing to play yet');
        return;
      }
      actions.playQueue(queue, { shuffle: false, source: 'Crate' });
    },
    [store, status, actions, toast],
  );

  const removeItem = useCallback(
    (item: CrateItem) => {
      void remove(item.listingId);
      toast.show('Removed from Crate', { action: { label: 'Undo', onPress: () => void add(item.listing) } });
    },
    [remove, add, toast],
  );

  const removeUnavailable = () => unavailable.forEach((i) => void remove(i.listingId));

  const header = (
    <View style={{ paddingTop: insets.top + spacing.md, paddingBottom: spacing.sm, gap: spacing.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View>
          <Text accessibilityRole="header" style={[type.largeTitle, { color: colors.text }]}>
            Crate
          </Text>
          {items.length > 0 && <Text style={[type.secondary, { color: colors.secondary }]}>{itemCountText(items.length)}</Text>}
        </View>
        {items.length > 0 && (
          <Button label="Play all" variant="plain" onPress={() => void play(recent(items))} />
        )}
      </View>
      {items.length > 0 && <Segmented options={VIEWS} value={view} onChange={setView} />}
      {items.length > 0 && failedChecks === 0 && (
        <Text style={[type.caption, { color: colors.tertiary }]}>{checking ? 'Checking availability…' : 'Checked just now'}</Text>
      )}
      {failedChecks > 0 && (
        <InlineError message={failedChecks === 1 ? "Couldn't check 1 record" : `Couldn't check ${failedChecks} records`} onRetry={retryChecks} />
      )}
      {unavailable.length > 0 && (
        <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: layout.minTouch }}>
          <Text style={[type.secondary, { color: colors.warning, flex: 1 }]}>{unavailable.length} no longer for sale</Text>
          <Pressable accessibilityRole="button" onPress={removeUnavailable} style={{ minHeight: layout.minTouch, justifyContent: 'center' }}>
            <Text style={[type.secondary, { color: colors.accent, fontWeight: '600' }]}>Remove</Text>
          </Pressable>
        </View>
      )}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
    <FlatList
      onScroll={onScroll}
      scrollEventThrottle={16}
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ paddingHorizontal: spacing.xl, paddingBottom: layout.tabBarHeight + miniInset + spacing.xxl }}
      data={rows}
      keyExtractor={(r) => r.key}
      ListHeaderComponent={header}
      ListEmptyComponent={
        !loaded ? (
          showSkeleton ? <RowSkeletons /> : <View />
        ) : (
          <EmptyState message="Your Crate is empty" actionLabel="Back to sellers" onAction={() => router.navigate('/')} />
        )
      }
      renderItem={({ item: r }) =>
        r.kind === 'header' ? (
          <GroupHeader
            seller={r.seller}
            summary={[itemCountText(r.items.length), subtotal(r.items, status, currency, rates)].filter(Boolean).join(' · ')}
            onPlay={() => void play(r.items)}
            onOpen={() => router.push({ pathname: '/seller/[username]', params: { username: r.seller } })}
          />
        ) : (
          <CrateRow
            item={r.item}
            showSeller={r.showSeller}
            unavailable={isUnavailable(r.item, status)}
            heard={heardReleases.has(r.item.listing.releaseId)}
            status={(status.get(r.item.listingId) ?? r.item.listing.status) === 'removed' ? 'Removed' : 'Sold'}
            currency={currency}
            rates={rates}
            onPressIn={() => prefetch(r.item.listing.releaseId)}
            onOpen={() => router.push({ pathname: '/release/[id]', params: { id: String(r.item.listing.releaseId) } })}
            onBuy={() => buy(r.item.listingId)}
            onRemove={() => removeItem(r.item)}
          />
        )
      }
    />
    <CompactTitleBar title="Crate" y={y} />
    </View>
  );
}
