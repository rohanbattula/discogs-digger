import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';

import { Button } from '../../components/Button';
import { ScreenShell } from '../../components/ScreenShell';
import { useRenderTiming } from '../../perf/useRenderTiming';
import { formatCount } from '../../sellers/format';
import { useFx } from '../../fx';
import { DigCard } from '../../sellers/DigCard';
import { useDigs, useHeard, usePassed, useSellers, useSuggestedSellers } from '../../sellers/hooks';
import { HomeSellerRow } from '../../sellers/HomeSellerRow';
import { SellerAvatar } from '../../sellers/SellerAvatar';
import { Skeleton, SkeletonText } from '../../ui/Skeleton';
import { useDelayedFlag } from '../../ui/useDelayedFlag';
import { isStale } from '../../sync/engine';
import { colors, spacing, type } from '../../theme/tokens';
import type { Seller } from '../../model/types';

export default function Home() {
  useRenderTiming('Home');
  const router = useRouter();
  const { sellers, loaded, removeSeller, setPinned } = useSellers();
  const suggested = useSuggestedSellers();
  const digs = useDigs();
  const passed = usePassed();
  const heard = useHeard();
  const fx = useFx();
  const digContext = useMemo(
    () => ({ passedReleaseIds: passed.ids, heardListingIds: heard.listingIds, rates: fx.rates, currency: fx.currency }),
    [passed.ids, heard.listingIds, fx.rates, fx.currency],
  );
  const showPlaceholders = useDelayedFlag(150, !loaded);
  const [now] = useState(() => Date.now());

  const open = (username: string) => router.push({ pathname: '/seller/[username]', params: { username } });
  const add = () => router.push('/add-seller');

  const confirmRemove = (s: Seller) =>
    Alert.alert(`Remove ${s.username}?`, 'Its cached listings are deleted.', [
      { text: 'Remove', style: 'destructive', onPress: () => void removeSeller(s.username) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  const options = (s: Seller) =>
    Alert.alert(s.username, undefined, [
      { text: s.pinned ? 'Unpin' : 'Pin', onPress: () => void setPinned(s.username, !s.pinned) },
      { text: 'Remove', style: 'destructive', onPress: () => confirmRemove(s) },
      { text: 'Cancel', style: 'cancel' },
    ]);

  return (
    <ScreenShell title="Home" right={sellers.length > 0 ? <View testID="home-add"><Button variant="plain" label="Add" onPress={add} /></View> : null}>
      {loaded && sellers.length === 0 ? (
        <View style={{ marginTop: 80, alignItems: 'center', gap: spacing.lg }}>
          <Text accessibilityRole="header" style={[type.section, { color: colors.text }]}>
            No sellers yet
          </Text>
          <View testID="home-add-seller">
            <Button label="Add seller" onPress={add} />
          </View>
        </View>
      ) : (
        <View testID="home-sellers" style={{ marginTop: spacing.lg }}>
          {!loaded && showPlaceholders
            ? [0, 1, 2, 3].map((i) => (
                <View
                  key={i}
                  testID="home-seller-placeholder"
                  style={{ minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.hairline }}
                >
                  <Skeleton width={44} height={44} radius={22} />
                  <View style={{ flex: 1, gap: spacing.sm }}>
                    <SkeletonText width="45%" lineHeight={18} />
                    <SkeletonText width="65%" lineHeight={14} />
                  </View>
                </View>
              ))
            : null}
          {sellers.map((s) => (
            <HomeSellerRow
              key={s.username}
              seller={s}
              stale={isStale(s.lastSyncedAt, now)}
              now={now}
              onOpen={() => open(s.username)}
              onTogglePin={() => void setPinned(s.username, !s.pinned)}
              onRemove={() => confirmRemove(s)}
              onOptions={() => options(s)}
            />
          ))}
        </View>
      )}

      {digs.digs.length > 0 ? (
        <View style={{ marginTop: spacing.xxl }}>
          <Text accessibilityRole="header" style={[type.section, { color: colors.text, marginBottom: spacing.md }]}>
            Saved Digs
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 14 }}
            // The screen's own side padding is the shell's; the cards bleed to the edge by scrolling.
          >
            {digs.digs.map((d) => (
              <DigCard
                key={d.id}
                dig={d}
                context={digContext}
                onOpen={() => router.push({ pathname: '/seller/[username]', params: { username: d.seller, digId: d.id } })}
                onDelete={() =>
                  Alert.alert(`Delete ${d.name}?`, undefined, [
                    { text: 'Delete', style: 'destructive', onPress: () => void digs.remove(d.id) },
                    { text: 'Cancel', style: 'cancel' },
                  ])
                }
              />
            ))}
          </ScrollView>
        </View>
      ) : null}

      {suggested.length > 0 ? (
        <View style={{ marginTop: spacing.xxl }}>
          <Text accessibilityRole="header" style={[type.section, { color: colors.text }]}>
            Suggested
          </Text>
          {suggested.map((s) => (
            <View
              key={s.username}
              style={{
                minHeight: 56,
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing.md,
                borderBottomWidth: 1,
                borderBottomColor: colors.hairline,
              }}
            >
              <SellerAvatar username={s.username} />
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={[type.rowTitle, { color: colors.text }]}>
                  {s.username}
                </Text>
                <Text style={[type.secondary, { color: colors.secondary }]}>
                  {formatCount(s.crated)} in your Crate
                </Text>
              </View>
              <View testID={`suggested-add-${s.username}`}>
                <Button
                  variant="plain"
                  label="Add"
                  onPress={() => router.push({ pathname: '/add-seller', params: { username: s.username } })}
                />
              </View>
            </View>
          ))}
        </View>
      ) : null}
    </ScreenShell>
  );
}
