import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Keyboard, Pressable, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { convert, formatConverted, formatPrice } from '../../fx/rates';
import { useFx } from '../../fx';
import { heardReleaseIdsFor, metaLine } from '../../listings/format';
import { useHeard, usePassed } from '../../sellers/hooks';
import { useSettings } from '../../settings/SettingsProvider';
import { useMiniPlayerInset } from '../../player';
import { CompactTitleBar, useCollapsingTitle } from '../../ui/CollapsingTitle';
import { useRenderTiming } from '../../perf/useRenderTiming';
import { useBuy } from '../../browser/useBuy';
import { useData } from '../../sellers/SellersContext';
import { addRecent, MIN_QUERY, parseRecent, RECENT_KEY, searchIndex, type ReleaseHit } from '../../search/local';
import { useStockIndex } from '../../search/useStockIndex';
import { colors, layout, radii, spacing, type } from '../../theme/tokens';
import { EmptyState } from '../../ui/EmptyState';
import { usePrefetchRelease } from '../../ui/usePrefetchRelease';
import { RowSkeletons } from '../../ui/RowSkeleton';
import { useDelayedFlag } from '../../ui/useDelayedFlag';

const DEBOUNCE_MS = 200;

function Copy({ seller, price, cond, onBuy }: { seller: string; price: string; cond: string; onBuy: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: layout.minTouch, gap: spacing.md }}>
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={[type.secondary, { color: colors.text }]}>
          {seller}
        </Text>
        <Text numberOfLines={1} style={[type.caption, { color: colors.secondary }]}>
          {[price, cond].filter(Boolean).join(' · ')}
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Buy from ${seller}`}
        onPress={onBuy}
        style={{ minHeight: layout.minTouch, minWidth: 56, paddingHorizontal: spacing.md, borderRadius: radii.chip, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}
      >
        <Text style={[type.secondary, { color: colors.accent, fontWeight: '600' }]}>Buy</Text>
      </Pressable>
    </View>
  );
}

export default function Search() {
  useRenderTiming('Search');
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const miniInset = useMiniPlayerInset();
  const { y, onScroll } = useCollapsingTitle();
  const { store, filler } = useData();
  const { currency, rates } = useFx();
  const buy = useBuy();
  const prefetch = usePrefetchRelease();
  const { index, sellerCount, loaded } = useStockIndex();
  const { settings } = useSettings();
  const passed = usePassed();
  const heard = useHeard();
  // Listings synced before the catalog was loaded lack their label and year: fill them in from it.
  const lacking = useMemo(() => [...new Set(index.filter((e) => !e.listing.release).map((e) => e.listing.seller))].sort().join('|'), [index]);
  useEffect(() => {
    for (const u of lacking.split('|')) if (u) void filler.resolveFromCatalog(u);
  }, [lacking, filler]);
  const [text, setText] = useState('');
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  // The field is uncontrolled (a controlled value drops characters typed right after focus), so set it through the ref.
  const setField = (v: string) => {
    input.current?.setNativeProps({ text: v });
    setText(v);
  };
  const [query, setQuery] = useState('');
  const [recent, setRecent] = useState<string[]>([]);

  useEffect(() => {
    void store.getKv(RECENT_KEY).then((raw) => setRecent(parseRecent(raw)));
  }, [store]);
  useEffect(() => {
    const t = setTimeout(() => setQuery(text), DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [text]);

  // Passed releases stay out of the results unless Settings says to show them.
  const visibleIndex = useMemo(
    () => (settings.showPassed ? index : index.filter((e) => !passed.ids.has(e.listing.releaseId))),
    [index, settings.showPassed, passed.ids],
  );
  const heardReleases = useMemo(
    () => heardReleaseIdsFor(visibleIndex.map((e) => e.listing), heard.listingIds),
    [visibleIndex, heard.listingIds],
  );
  // Typing stays smooth: the index scan runs at lower priority than the text field (NFR-10).
  const deferredQuery = useDeferredValue(query);
  const result = useMemo(
    () => searchIndex(visibleIndex, deferredQuery, (l) => convert(l.price, l.currency, currency, rates) ?? l.price),
    [visibleIndex, deferredQuery, currency, rates],
  );

  const saveRecent = useCallback(
    (next: string[]) => {
      setRecent(next);
      void store.setKv(RECENT_KEY, JSON.stringify(next));
    },
    [store],
  );
  const remember = () => saveRecent(addRecent(recent, text));
  const searching = text.trim().length >= MIN_QUERY;
  const showSkeleton = useDelayedFlag(150, searching && !loaded);

  const detailed = (h: ReleaseHit) => h.copies.find((c) => c.release) ?? h.copies[0];
  const renderHit = ({ item: h }: { item: ReleaseHit }) => (
    <View style={{ paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.hairline }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${h.artist}, ${h.title}`}
        onPressIn={() => prefetch(h.releaseId)}
        onPress={() => {
          // The list keeps taps while the keyboard is up ("handled"), so close it here.
          Keyboard.dismiss();
          remember();
          router.push({ pathname: '/release/[id]', params: { id: String(h.releaseId) } });
        }}
        style={{ flexDirection: 'row', gap: spacing.md, alignItems: 'center', minHeight: 56, opacity: heardReleases.has(h.releaseId) ? 0.5 : 1 }}
      >
        <Image source={h.thumb ? { uri: h.thumb } : undefined} style={{ width: 52, height: 52, borderRadius: radii.listArt, backgroundColor: colors.raised }} contentFit="cover" />
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={[type.rowTitle, { color: colors.text }]}>
            {h.title}
          </Text>
          <Text numberOfLines={1} style={[type.secondary, { color: colors.secondary }]}>
            {h.artist}
          </Text>
          {!!metaLine(detailed(h)) && (
            <Text numberOfLines={1} style={[type.caption, { color: colors.tertiary }]}>
              {metaLine(detailed(h))}
            </Text>
          )}
          <Text style={[type.caption, { color: colors.tertiary }]}>
            {h.copies.length} at your sellers · from {formatConverted(h.copies[0].price, h.copies[0].currency, currency, rates)}
          </Text>
        </View>
      </Pressable>
      {h.copies.slice(0, 5).map((c) => (
        <Copy
          key={c.id}
          seller={c.seller}
          price={formatConverted(c.price, c.currency, currency, rates) + (c.currency.toUpperCase() === currency.toUpperCase() ? '' : ` (${formatPrice(c.price, c.currency)})`)}
          cond={[c.mediaCondition, c.sleeveCondition].filter(Boolean).join(' / ')}
          onBuy={() => {
            Keyboard.dismiss();
            buy(c.id);
          }}
        />
      ))}
    </View>
  );

  let empty;
  if (!searching) {
    empty =
      recent.length === 0 ? (
        <EmptyState message={loaded && sellerCount === 0 ? 'No sellers yet' : 'No recent searches'} />
      ) : (
        <View>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={[type.section, { color: colors.text }]}>Recent</Text>
            <Pressable accessibilityRole="button" onPress={() => saveRecent([])} style={{ minHeight: layout.minTouch, justifyContent: 'center' }}>
              <Text style={[type.secondary, { color: colors.accent }]}>Clear</Text>
            </Pressable>
          </View>
          {recent.map((r) => (
            <Pressable key={r} accessibilityRole="button" onPress={() => setField(r)} style={{ minHeight: layout.minTouch, justifyContent: 'center' }}>
              <Text style={[type.body, { color: colors.text }]}>{r}</Text>
            </Pressable>
          ))}
        </View>
      );
  } else if (!loaded) {
    empty = showSkeleton ? <RowSkeletons /> : <View />;
  } else if (query === text) {
    empty = <EmptyState message={`No results for "${text.trim()}"`} />;
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
    <FlatList
      onScroll={onScroll}
      scrollEventThrottle={16}
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ paddingHorizontal: spacing.xl, paddingBottom: layout.tabBarHeight + miniInset + spacing.xxl }}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      data={searching ? result.hits : []}
      keyExtractor={(h) => String(h.releaseId)}
      renderItem={renderHit}
      ListEmptyComponent={empty}
      ListHeaderComponent={
        <View style={{ paddingTop: insets.top + spacing.md, paddingBottom: spacing.md, gap: spacing.md }}>
          <Text accessibilityRole="header" style={[type.largeTitle, { color: colors.text }]}>
            Search
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: layout.minTouch, borderRadius: radii.button, backgroundColor: colors.raised, paddingLeft: spacing.md }}>
            <TextInput
              accessibilityLabel="Search your sellers' stock"
              ref={input}
              // Uncontrolled: a controlled value re-renders on every key and drops characters typed right after focus.
              defaultValue=""
              onChangeText={setText}
              onSubmitEditing={remember}
              placeholder="Artist, title, label, catalog number"
              placeholderTextColor={colors.tertiary}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
              style={[type.body, { flex: 1, color: colors.text, minHeight: layout.minTouch, padding: 0 }]}
            />
            {text.length > 0 && (
              <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setField('')} style={{ width: layout.minTouch, height: layout.minTouch, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={[type.rowTitle, { color: colors.secondary }]}>×</Text>
              </Pressable>
            )}
          </View>
          {searching && result.total > result.hits.length && (
            <Text style={[type.caption, { color: colors.tertiary }]}>Showing {result.hits.length} of {result.total}</Text>
          )}
        </View>
      }
    />
    <CompactTitleBar title="Search" y={y} />
    </View>
  );
}
