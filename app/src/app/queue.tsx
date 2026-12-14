import { Ionicons } from '@expo/vector-icons';
import { FlashList } from '@shopify/flash-list';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { QueueItem } from '../model/types';
import { usePlayerActions, usePlayerState } from '../player/contexts';
import { releaseCount } from '../player/queue';
import { colors, radii, spacing, type } from '../theme/tokens';

function Art({ item, size }: { item: QueueItem; size: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: radii.listArt, backgroundColor: colors.raised, overflow: 'hidden' }}>
      {item.thumb ? <Image source={item.thumb} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
    </View>
  );
}

function Mode({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      style={[styles.mode, on ? { backgroundColor: colors.accent } : null]}
    >
      <Text style={[styles.modeText, on ? { color: colors.onAccent } : null]}>{label}</Text>
    </Pressable>
  );
}

export default function Queue() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { items, index, current, playing, shuffle, skim, skimStartPercent, skimAdvanceSeconds } = usePlayerState();
  const a = usePlayerActions();

  const { thisRecord, upNext } = useMemo(() => {
    if (!current) return { thisRecord: [] as QueueItem[], upNext: [] as QueueItem[] };
    let end = index + 1;
    while (end < items.length && items[end].listingId === current.listingId) end++;
    return { thisRecord: items.slice(index + 1, end), upNext: items.slice(end) };
  }, [items, index, current]);

  const header = (
    <View>
      <View style={styles.top}>
        <Pressable onPress={() => router.back()} style={styles.icon} accessibilityRole="button" accessibilityLabel="Close queue">
          <Ionicons name="chevron-down" size={28} color={colors.text} />
        </Pressable>
        <Text style={styles.topTitle}>Queue</Text>
        <View style={styles.icon} />
      </View>

      {current ? (
        <View style={styles.now}>
          <Art item={current} size={56} />
          <View style={styles.nowText}>
            <Text style={styles.nowLabel}>{playing ? 'Now playing' : 'Paused'}</Text>
            <Text numberOfLines={1} style={styles.rowTitle}>
              {current.video.title}
            </Text>
            <Text numberOfLines={1} style={styles.rowSub}>
              {current.artist} · {current.title}
            </Text>
          </View>
        </View>
      ) : null}

      {thisRecord.length > 0 ? (
        <>
          <Text style={styles.section}>This record</Text>
          {thisRecord.map((it) => (
            <Pressable key={it.key} onPress={() => a.jumpTo(it.key)} style={styles.track} accessibilityRole="button">
              <Text style={styles.trackNo}>{it.trackIndex + 1}</Text>
              <Text numberOfLines={1} style={styles.trackName}>
                {it.video.title}
              </Text>
            </Pressable>
          ))}
        </>
      ) : null}

      <Text style={styles.section}>Playing next</Text>
      <View style={styles.modes}>
        <Mode label="Shuffle" on={shuffle} onPress={() => a.setShuffle(!shuffle)} />
        <Mode label="Skim" on={skim} onPress={() => a.setSkim(!skim)} />
      </View>
      {skim ? (
        <View style={styles.skim}>
          <View style={styles.skimRow}>
            <Text style={styles.skimLabel}>Start at</Text>
            <Text style={styles.skimValue}>{skimStartPercent}%</Text>
          </View>
          <View style={styles.skimRow}>
            <Text style={styles.skimLabel}>Advance after</Text>
            <Text style={styles.skimValue}>{skimAdvanceSeconds} s</Text>
          </View>
        </View>
      ) : null}

      <Text style={styles.upNext}>Up next · {upNext.length}</Text>
      {upNext.length > 0 ? (
        <Text style={styles.count}>
          {releaseCount(upNext)} {releaseCount(upNext) === 1 ? 'record' : 'records'}
        </Text>
      ) : null}
    </View>
  );

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <FlashList
        data={upNext}
        keyExtractor={(it) => it.key}
        ListHeaderComponent={header}
        ListEmptyComponent={<Text style={styles.empty}>Queue is empty</Text>}
        contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xl }}
        renderItem={({ item }) => (
          <View style={styles.item}>
            <Pressable
              style={styles.itemMain}
              onPress={() => a.jumpTo(item.key)}
              accessibilityRole="button"
              accessibilityLabel={`Play ${item.video.title}`}
            >
              <Art item={item} size={48} />
              <View style={styles.nowText}>
                <Text numberOfLines={1} style={styles.rowTitle}>
                  {item.video.title}
                </Text>
                <Text numberOfLines={1} style={styles.rowSub}>
                  {item.artist} · {item.title}
                </Text>
                <Text numberOfLines={1} style={styles.rowMeta}>
                  {item.trackIndex + 1} of {item.trackCount}
                </Text>
              </View>
            </Pressable>
            <Pressable
              onPress={() => a.remove(item.key)}
              style={styles.icon}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${item.video.title}`}
            >
              <Ionicons name="remove-circle-outline" size={22} color={colors.secondary} />
            </Pressable>
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#16161B' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 44, paddingHorizontal: spacing.sm },
  topTitle: { fontSize: 17, fontWeight: '600', color: colors.text },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  now: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginHorizontal: spacing.xl,
    marginTop: spacing.sm,
    padding: 10,
    borderRadius: radii.card,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  nowText: { flex: 1, minWidth: 0 },
  nowLabel: { ...type.caption, fontWeight: '600', color: colors.accent },
  rowTitle: { ...type.rowTitle, color: colors.text },
  rowSub: { ...type.secondary, color: colors.secondary },
  rowMeta: { ...type.caption, color: colors.tertiary },
  section: { ...type.section, color: colors.text, marginHorizontal: spacing.xl, marginTop: 22 },
  track: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 56,
    marginHorizontal: spacing.xl,
    marginTop: spacing.sm,
    paddingHorizontal: 14,
    borderRadius: radii.card,
    backgroundColor: colors.surface,
  },
  trackNo: { width: 28, ...type.secondary, color: colors.secondary },
  trackName: { flex: 1, ...type.rowTitle, color: colors.text },
  modes: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.xl, paddingTop: 10 },
  mode: {
    flex: 1,
    height: 44,
    borderRadius: radii.button,
    backgroundColor: colors.raised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeText: { fontSize: 15, fontWeight: '600', color: colors.text },
  skim: {
    marginHorizontal: spacing.xl,
    marginTop: spacing.md,
    padding: 14,
    borderRadius: radii.card,
    backgroundColor: colors.surface,
    gap: spacing.md,
  },
  skimRow: { flexDirection: 'row', justifyContent: 'space-between' },
  skimLabel: { ...type.secondary, color: colors.secondary },
  skimValue: { ...type.secondary, fontWeight: '600', color: colors.text },
  upNext: { ...type.section, color: colors.text, marginHorizontal: spacing.xl, marginTop: spacing.xxl - 4 },
  count: { ...type.caption, color: colors.secondary, marginHorizontal: spacing.xl, marginTop: 2, marginBottom: spacing.sm },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 68,
    paddingLeft: spacing.xl,
    paddingRight: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
  itemMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md, minWidth: 0 },
  empty: { ...type.body, color: colors.secondary, textAlign: 'center', padding: 36 },
});
