import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';

import { Button } from '../../components/Button';
import { ScreenShell } from '../../components/ScreenShell';
import { useRenderTiming } from '../../perf/useRenderTiming';
import { formatCount, sellerStats, syncLabel } from '../../sellers/format';
import { useDigs, useSellers, useSuggestedSellers } from '../../sellers/hooks';
import { SellerAvatar } from '../../sellers/SellerAvatar';
import { isStale } from '../../sync/engine';
import { colors, spacing, type } from '../../theme/tokens';
import type { Seller } from '../../model/types';

export default function Home() {
  useRenderTiming('Home');
  const router = useRouter();
  const { sellers, loaded, removeSeller, setPinned } = useSellers();
  const suggested = useSuggestedSellers();
  const digs = useDigs();
  const [now] = useState(() => Date.now());

  const open = (username: string) => router.push({ pathname: '/seller/[username]', params: { username } });
  const add = () => router.push('/add-seller');

  const options = (s: Seller) =>
    Alert.alert(s.username, undefined, [
      { text: s.pinned ? 'Unpin' : 'Pin', onPress: () => void setPinned(s.username, !s.pinned) },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () =>
          Alert.alert(`Remove ${s.username}?`, 'Its cached listings are deleted.', [
            { text: 'Remove', style: 'destructive', onPress: () => void removeSeller(s.username) },
            { text: 'Cancel', style: 'cancel' },
          ]),
      },
      { text: 'Cancel', style: 'cancel' },
    ]);

  return (
    <ScreenShell title="Home" right={sellers.length > 0 ? <Button variant="plain" label="Add" onPress={add} /> : null}>
      {loaded && sellers.length === 0 ? (
        <View style={{ marginTop: 80, alignItems: 'center', gap: spacing.lg }}>
          <Text accessibilityRole="header" style={[type.section, { color: colors.text }]}>
            No sellers yet
          </Text>
          <Button label="Add seller" onPress={add} />
        </View>
      ) : (
        <View style={{ marginTop: spacing.lg }}>
          {sellers.map((s) => {
            const stale = isStale(s.lastSyncedAt, now);
            const stats = sellerStats(s);
            return (
              <Pressable
                key={s.username}
                accessibilityRole="button"
                accessibilityLabel={`${s.username}${s.pinned ? ', pinned' : ''}`}
                accessibilityHint="Long press for pin and remove"
                onPress={() => open(s.username)}
                onLongPress={() => options(s)}
                style={{
                  minHeight: 64,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: spacing.md,
                  borderBottomWidth: 1,
                  borderBottomColor: colors.hairline,
                }}
              >
                <SellerAvatar username={s.username} url={s.avatarUrl} />
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={[type.rowTitle, { color: colors.text }]}>
                    {s.pinned ? '• ' : ''}
                    {s.username}
                  </Text>
                  {stats ? (
                    <Text numberOfLines={1} style={[type.secondary, { color: colors.secondary }]}>
                      {stats}
                    </Text>
                  ) : null}
                </View>
                <Text style={[type.caption, { color: stale && s.lastSyncedAt ? colors.warning : colors.tertiary }]}>
                  {syncLabel(s, now, stale)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}

      {digs.digs.length > 0 ? (
        <View style={{ marginTop: spacing.xxl }}>
          <Text accessibilityRole="header" style={[type.section, { color: colors.text }]}>
            Digs
          </Text>
          {digs.digs.map((d) => (
            <Pressable
              key={d.id}
              accessibilityRole="button"
              accessibilityLabel={`${d.name}, ${d.seller}`}
              accessibilityHint="Long press to delete"
              onPress={() => router.push({ pathname: '/seller/[username]', params: { username: d.seller, digId: d.id } })}
              onLongPress={() =>
                Alert.alert(`Delete ${d.name}?`, undefined, [
                  { text: 'Delete', style: 'destructive', onPress: () => void digs.remove(d.id) },
                  { text: 'Cancel', style: 'cancel' },
                ])
              }
              style={{
                minHeight: 56,
                justifyContent: 'center',
                borderBottomWidth: 1,
                borderBottomColor: colors.hairline,
              }}
            >
              <Text numberOfLines={1} style={[type.rowTitle, { color: colors.text }]}>
                {d.name}
              </Text>
              <Text numberOfLines={1} style={[type.secondary, { color: colors.secondary }]}>
                {d.seller}
              </Text>
            </Pressable>
          ))}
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
              <SellerAvatar username={s.username} url={null} />
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={[type.rowTitle, { color: colors.text }]}>
                  {s.username}
                </Text>
                <Text style={[type.secondary, { color: colors.secondary }]}>
                  {formatCount(s.crated)} in your Crate
                </Text>
              </View>
              <Button
                variant="plain"
                label="Add"
                onPress={() => router.push({ pathname: '/add-seller', params: { username: s.username } })}
              />
            </View>
          ))}
        </View>
      ) : null}
    </ScreenShell>
  );
}
