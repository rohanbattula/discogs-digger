import { FlashList } from '@shopify/flash-list';
import { Image } from 'expo-image';
import { useQueryClient } from '@tanstack/react-query';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActionSheetIOS, Alert, Platform, Pressable, RefreshControl, Text, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '../../auth/AuthContext';
import { BackButton } from '../../components/BackButton';
import {
  DEFAULT_FILTERS,
  FilterChips,
  FiltersButton,
  SearchField,
  SortMenu,
  deserializeFilters,
  filtersNeedRelease,
  serializeFilters,
  useFilteredListings,
  activeChips,
  type FilterContext,
} from '../../filters';
import { useFx } from '../../fx';
import { useSettings } from '../../settings/SettingsProvider';
import { FilterSheet, ToolbarButton } from '../../listings/FilterSheet';
import { heardReleaseIdsFor } from '../../listings/format';
import { closeOpenRow, GRID_GAP, GridSkeleton, ListingRow, ListingRowSkeleton } from '../../listings/ListingRow';
import type { Listing } from '../../model/types';
import { useRenderTiming } from '../../perf/useRenderTiming';
import { listingsToQueue, useCurrentListingId, useMiniPlayerInset, usePlayerActions, usePlayerState } from '../../player';
import {
  useCrate,
  useDigs,
  useEnsureReleases,
  useHeard,
  usePassed,
  useSeller,
  useSellerListings,
  useLookupsBusy,
  useSync,
  useVisit,
} from '../../sellers/hooks';
import { useData } from '../../sellers/SellersContext';
import { SellerSyncHeader } from '../../sellers/SellerSyncHeader';
import { sellerHeaderLine } from '../../sellers/format';
import { colors, layout, spacing, type } from '../../theme/tokens';
import { EmptyState, FullScreenError, UpdatingNote, BannerSlot, useBanner, useDelayedFlag, useToast } from '../../ui';
import { releaseQuery } from '../../ui/release';

type Mode = 'list' | 'grid';

/** Play and Shuffle make sure about this many results have their videos before queuing. */
const PLAY_FIRST = 20;
/** How many listings without release details a filter may look up on its own. */
const FILTER_LOOKUP_CAP = 60;
/** How long "Styles still loading" stays up; lookups for releases off the catalog can run for minutes. */
const LOOKUP_BANNER_MS = 5000;
const VIEWABILITY = { itemVisiblePercentThreshold: 30, minimumViewTime: 150 } as const;

/** Skim on or off for what plays next (Main.dc.html). Its own component so play state changes re-render only this. */
function SkimToggle() {
  const { skim } = usePlayerState();
  const { setSkim } = usePlayerActions();
  return <ToolbarButton label="Skim" testID="seller-skim" selected={skim} onPress={() => setSkim(!skim)} />;
}

export default function SellerScreen() {
  useRenderTiming('Seller');
  const { username, digId } = useLocalSearchParams<{ username: string; digId?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { client } = useAuth();
  const queryClient = useQueryClient();
  const banner = useBanner();
  const toast = useToast();

  const seller = useSeller(username);
  const { listings, loaded } = useSellerListings(username);
  const sync = useSync(username);
  const visit = useVisit(username);
  // Until the previous visit time is read, nothing counts as new: no badges, no New filtering.
  const lastVisit = visit.ready ? visit.lastVisit : null;
  const passed = usePassed();
  const heard = useHeard();
  const crate = useCrate();
  const digs = useDigs(username);
  const fx = useFx();
  const player = usePlayerActions();
  const playingId = useCurrentListingId();
  const miniInset = useMiniPlayerInset();
  const ensure = useEnsureReleases();
  const { store, filler } = useData();
  const lookupsBusy = useLookupsBusy();

  // Swipe actions never stay open across screens: close the open row when this screen loses focus.
  useFocusEffect(useCallback(() => closeOpenRow, []));

  const [openedAt] = useState(() => Date.now());
  const [mode, setMode] = useState<Mode>('list');
  const [sheet, setSheet] = useState(false);

  // `seller` is null both before the read finishes and for an unknown name; only the second is an error.
  const [exists, setExists] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    void store.getSeller(username).then((s) => alive && setExists(s !== null));
    return () => {
      alive = false;
    };
  }, [store, username]);

  const found = seller !== null;
  const { refreshIfStale } = sync;

  // Open from the cache, refresh in the background when it is over 24h old (FR-3.6).
  useEffect(() => {
    // A seller synced before the catalog was loaded gets its release details from it right away.
    if (seller) void filler.resolveFromCatalog(seller.username);
    if (seller) refreshIfStale(seller);
    // Only on opening: later seller updates come from the sync itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [found]);

  const heardReleaseIds = useMemo(() => heardReleaseIdsFor(listings, heard.listingIds), [listings, heard.listingIds]);
  const ctx = useMemo<FilterContext>(
    () => ({
      passedReleaseIds: passed.ids,
      lastVisitAt: lastVisit,
      rates: fx.rates,
      currency: fx.currency,
      heardReleaseIds,
    }),
    [passed.ids, lastVisit, fx.rates, fx.currency, heardReleaseIds],
  );
  // Settings' "Show passed" is where the filter starts; the sheet can still change it here.
  const { settings } = useSettings();
  const { filters, dispatch, results, facets } = useFilteredListings(listings, ctx, {
    ...DEFAULT_FILTERS,
    showPassed: settings.showPassed,
  });

  // Opening a saved Dig applies its filters once.
  const appliedDig = useRef<string | null>(null);
  useEffect(() => {
    if (!digId || appliedDig.current === digId) return;
    const dig = digs.digs.find((d) => d.id === digId);
    if (!dig) return;
    appliedDig.current = digId;
    const raw = typeof dig.filters === 'string' ? dig.filters : JSON.stringify(dig.filters);
    dispatch({ type: 'load', filters: deserializeFilters(raw) });
  }, [digId, digs.digs, dispatch]);

  // Filters on styles, year and the like can only match listings that have their release details. Rows
  // the list never shows (because the filter hides them) would never ask, so ask for a first batch here.
  const ensureForFilters = useEnsureReleases();
  const askedForFilters = useRef(new Set<number>());
  const needsRelease = filtersNeedRelease(filters);
  useEffect(() => {
    if (!needsRelease) return;
    const asked = askedForFilters.current;
    const ids: number[] = [];
    for (const l of listings) {
      if (l.release) continue;
      if (asked.has(l.id)) ids.push(l.id);
      else if (asked.size < FILTER_LOOKUP_CAP) {
        asked.add(l.id);
        ids.push(l.id);
      }
    }
    if (ids.length > 0) void ensureForFilters(ids, 'visible').catch(() => {});
  }, [needsRelease, listings, ensureForFilters]);

  // Banners for a capped inventory and for incomplete style filtering (FR-8.10). The second only shows
  // while some listing still lacks its release details: once the fallback has filled them in it is moot.
  const capped = seller?.capped ?? false;
  const anyMissingRelease = useMemo(() => listings.some((l) => !l.release), [listings]);
  // Only while lookups are actually running: releases the catalog doesn't have wait on Discogs for as long as they stay off screen.
  const limited = anyMissingRelease && lookupsBusy;
  useEffect(() => {
    const cappedId = `capped:${username}`;
    const limitedId = `limited:${username}`;
    if (capped) banner.show({ id: cappedId, message: 'Showing the newest 10,000 listings' });
    if (limited) banner.show({ id: limitedId, message: 'Styles still loading', autoHideMs: LOOKUP_BANNER_MS });
    return () => {
      banner.dismiss(cappedId);
      banner.dismiss(limitedId);
    };
  }, [capped, limited, username, banner]);

  // Latest state for the stable row callbacks.
  const latest = useRef({ crate, passed, toast, listings, results: [] as Listing[] });
  useEffect(() => {
    latest.current = { crate, passed, toast, listings, results };
  });
  const prefetched = useRef(new Set<string>());

  const onPress = useCallback(
    (l: Listing) => router.push({ pathname: '/release/[id]', params: { id: String(l.releaseId) } }),
    [router],
  );
  const onPressIn = useCallback(
    (l: Listing) => {
      void queryClient.prefetchQuery(releaseQuery(client, l.releaseId, store));
    },
    [queryClient, client, store],
  );
  const onLike = useCallback((l: Listing) => {
    const { crate: c } = latest.current;
    if (c.has(l.id)) void c.remove(l.id);
    else void c.add(l);
  }, []);
  const onPass = useCallback((l: Listing) => {
    const { passed: p, toast: t } = latest.current;
    void p.pass(l.releaseId);
    t.show(`Passed ${l.title}`, { action: { label: 'Undo', onPress: () => void p.unpass(l.releaseId) } });
  }, []);

  // Rows on screen ask for their release details when the catalog couldn't fill them (NFR-12).
  const onViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: { item?: Listing; index?: number | null }[] }) => {
      const ids = viewableItems.flatMap((v) => (v.item && !v.item.release ? [v.item.id] : []));
      if (ids.length > 0) void ensure(ids, 'visible').catch(() => {});
      // Thumbnails for the next screenful, so scrolling finds them loaded (NFR-8.2).
      const last = Math.max(-1, ...viewableItems.map((v) => v.index ?? -1));
      if (last >= 0) {
        const urls = latest.current.results
          .slice(last + 1, last + 1 + viewableItems.length)
          .flatMap((l) => (l.thumb && !prefetched.current.has(l.thumb) ? [l.thumb] : []));
        urls.forEach((u) => prefetched.current.add(u));
        if (urls.length > 0) void Image.prefetch(urls);
      }
    },
    [ensure],
  );

  const playResults = async (shuffle: boolean) => {
    const digName = digs.digs.find((d) => d.id === appliedDig.current)?.name;
    const start = (items: ReturnType<typeof listingsToQueue>) => player.playQueue(items, { shuffle, source: digName ?? username });
    // Play at once with what is already resolved; the mini-player must not wait on lookups.
    let items = listingsToQueue(results);
    const head = results.slice(0, PLAY_FIRST);
    const missing = head.filter((l) => !l.release).map((l) => l.id);
    if (items.length > 0) {
      const queue = start(items);
      if (missing.length > 0) {
        // Fill in the rest of the first page in the background and add it to the queue as it resolves.
        void ensure(missing, 'play')
          .then(() => store.getListings(missing))
          .then((fresh) => {
            const extra = listingsToQueue(missing.flatMap((id) => fresh.get(id) ?? []));
            // Only into this queue: another may have started meanwhile.
            if (extra.length > 0) player.appendQueue(extra, queue);
          })
          .catch(() => {});
      }
      return;
    }
    if (missing.length > 0) {
      // Nothing playable yet: start the lookups and play as soon as the first listing resolves.
      await ensure(missing, 'play').catch(() => {});
      const fresh = await store.getListings(head.map((l) => l.id));
      items = listingsToQueue(results.map((l) => fresh.get(l.id) ?? l));
    }
    if (items.length === 0) {
      toast.show('Nothing to play in these results');
      return;
    }
    start(items);
  };

  const saveDig = (name: string) => {
    void digs.save({
      id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
      seller: username,
      name,
      filters: serializeFilters(filters),
      createdAt: new Date().toISOString(),
    });
    toast.show('Saved to Home');
  };

  const syncing = sync.running;

  // Pull to refresh runs the normal resume/refresh sync; the spinner stays until it finishes.
  const [pulling, setPulling] = useState(false);
  const wasSyncing = useRef(false);
  const syncingNow = useRef(syncing);
  useEffect(() => {
    syncingNow.current = syncing;
    if (wasSyncing.current && !syncing) setPulling(false);
    wasSyncing.current = syncing;
  }, [syncing]);
  const onRefresh = () => {
    setPulling(true);
    if (!syncing) sync.start('auto');
    // A refresh that had nothing to do never flips `running`; don't leave the spinner up.
    setTimeout(() => {
      if (!syncingNow.current) setPulling(false);
    }, 1500);
  };

  const openMenu = () => {
    const fullRefresh = () => sync.fullRefresh();
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: ['Full refresh', 'Cancel'], cancelButtonIndex: 1, userInterfaceStyle: 'dark' },
        (i) => {
          if (i === 0) fullRefresh();
        },
      );
    } else {
      Alert.alert(seller?.username ?? username, undefined, [
        { text: 'Full refresh', onPress: fullRefresh },
        { text: 'Cancel', style: 'cancel' },
      ]);
    }
  };
  const canFullRefresh = seller !== null && seller.lastSyncedAt !== null && !syncing && sync.progress.state !== 'cancelled' && sync.progress.state !== 'error';
  const showSkeleton = useDelayedFlag(150, listings.length === 0 && (!loaded || syncing));
  const noElectronic = loaded && !syncing && listings.length === 0 && seller?.lastSyncedAt != null;
  const noMatch = listings.length > 0 && results.length === 0;
  // A first sync that failed and left nothing to show (FR-8.9).
  const firstSyncFailed = loaded && !syncing && sync.progress.state === 'error' && listings.length === 0 && seller?.lastSyncedAt == null;

  const columns = mode === 'grid' ? 2 : 1;
  const cellWidth = Math.floor((width - spacing.xl * 2 - GRID_GAP) / 2);

  const activeCount = activeChips(filters, fx.currency).length;
  const header = seller ? (
    <View style={{ gap: spacing.lg, paddingHorizontal: spacing.xl, paddingTop: spacing.xs, paddingBottom: spacing.md }}>
      <Text testID="seller-stats" numberOfLines={1} style={[type.caption, { color: colors.secondary }]}>
        {sellerHeaderLine(seller, openedAt)}
      </Text>
      <SellerSyncHeader
        seller={seller}
        progress={sync.progress}
        onCancel={sync.cancel}
        onResume={() => sync.start('auto')}
        onRetry={() => sync.start('auto')}
      />
      <UpdatingNote visible={syncing && listings.length > 0} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <View style={{ flex: 1 }}>
          <SearchField value={filters.query} onChangeText={(v) => dispatch({ type: 'setQuery', value: v })} />
        </View>
        <FiltersButton count={activeCount} onPress={() => setSheet(true)} />
      </View>
      {activeCount > 0 ? (
        <View style={{ marginHorizontal: -spacing.xl }}>
          <FilterChips filters={filters} currency={fx.currency} onOpenPanel={() => setSheet(true)} dispatch={dispatch} />
        </View>
      ) : null}
      {noMatch ? null : (
        <View style={{ gap: spacing.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <Text style={[type.secondary, { flex: 1, color: colors.secondary }]} accessibilityLiveRegion="polite">
              {results.length.toLocaleString('en-US')} {results.length === 1 ? 'record' : 'records'}
            </Text>
            <SortMenu sortKey={filters.sortKey} sortDir={filters.sortDir} onChange={(key, dir) => dispatch({ type: 'setSort', key, dir })} />
            <Pressable
              testID="seller-view-toggle"
              accessibilityRole="button"
              accessibilityLabel={mode === 'list' ? 'Show as grid' : 'Show as list'}
              onPress={() => setMode(mode === 'list' ? 'grid' : 'list')}
              hitSlop={{ top: 6, bottom: 6 }}
              style={{ height: 32, paddingLeft: spacing.sm, alignItems: 'center', justifyContent: 'center' }}
            >
              <Text style={[type.secondary, { fontWeight: '500', color: colors.accent }]}>{mode === 'list' ? 'Grid' : 'List'}</Text>
            </Pressable>
          </View>
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <ToolbarButton label="Play" testID="seller-play" primary onPress={() => void playResults(false)} />
            <ToolbarButton label="Shuffle" testID="seller-shuffle" onPress={() => void playResults(true)} />
            <SkimToggle />
          </View>
        </View>
      )}
    </View>
  ) : null;

  const empty = noElectronic ? (
    <EmptyState message="This seller has no electronic vinyl" />
  ) : noMatch ? (
    <EmptyState message="No records match these filters" actionLabel="Reset" onAction={() => dispatch({ type: 'reset' })} />
  ) : showSkeleton ? (
    mode === 'grid' ? (
      <GridSkeleton cellWidth={cellWidth} />
    ) : (
      <View>
        {Array.from({ length: 8 }, (_, i) => (
          <ListingRowSkeleton key={i} />
        ))}
      </View>
    )
  ) : null;

  const renderItem = ({ item }: { item: Listing }) => {
    const row = (
      <ListingRow
        listing={item}
        variant={mode}
        cellWidth={cellWidth}
        currency={fx.currency}
        rates={fx.rates}
        lastVisitAt={lastVisit}
        heard={heardReleaseIds.has(item.releaseId)}
        liked={crate.ids.has(item.id)}
        playing={playingId === item.id}
        onPress={onPress}
        onPressIn={onPressIn}
        onLike={onLike}
        onPass={onPass}
      />
    );
    return mode === 'grid' ? <View style={{ alignItems: 'center' }}>{row}</View> : row;
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top }}>
      <View style={{ paddingHorizontal: spacing.xl, paddingTop: spacing.sm, flexDirection: 'row', alignItems: 'center' }}>
        <BackButton testID="seller-back" onPress={() => router.back()} />
        <Text
          accessibilityRole="header"
          numberOfLines={1}
          ellipsizeMode="tail"
          style={{ flex: 1, fontSize: 22, fontWeight: '700', letterSpacing: -0.3, color: colors.text }}
        >
          {seller?.username ?? username}
        </Text>
        {canFullRefresh ? (
          <Pressable
            testID="seller-menu"
            accessibilityRole="button"
            accessibilityLabel="More"
            onPress={openMenu}
            style={{ width: layout.minTouch, height: layout.minTouch, alignItems: 'flex-end', justifyContent: 'center' }}
          >
            <Ionicons name="ellipsis-horizontal" size={24} color={colors.accent} />
          </Pressable>
        ) : null}
      </View>
      <BannerSlot style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.sm }} />
      {firstSyncFailed ? (
        <FullScreenError
          title="Couldn't load this seller's records"
          actionLabel="Retry"
          onAction={() => sync.start('auto')}
        />
      ) : seller ? (
        <FlashList
          key={mode}
          data={results}
          numColumns={columns}
          keyExtractor={(l) => String(l.id)}
          renderItem={renderItem}
          extraData={{ mode, playingId, ids: crate.ids, heardReleaseIds, rates: fx.rates, currency: fx.currency, last: lastVisit }}
          getItemType={() => mode}
          ListHeaderComponent={header}
          ListEmptyComponent={empty}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{ paddingBottom: miniInset + insets.bottom + spacing.xxl }}
          onScrollBeginDrag={closeOpenRow}
          refreshControl={<RefreshControl refreshing={pulling} onRefresh={onRefresh} tintColor={colors.accent} colors={[colors.accent]} />}
          onViewableItemsChanged={onViewableItemsChanged}
          viewabilityConfig={VIEWABILITY}
        />
      ) : exists === false ? (
        <FullScreenError title="Seller not found" actionLabel="Back to Home" onAction={() => router.back()} />
      ) : null}
      <FilterSheet
        visible={sheet}
        filters={filters}
        facets={facets}
        dispatch={dispatch}
        resultCount={results.length}
        currency={fx.currency}
        onClose={() => setSheet(false)}
        onSaveDig={saveDig}
        subtitle={seller?.username ?? username}
      />
    </View>
  );
}
