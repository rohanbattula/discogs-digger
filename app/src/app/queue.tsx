import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  FlatList,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { QueueItem } from '../model/types';
import { ArtworkBackdrop } from '../player/ArtworkBackdrop';
import { usePlayerActions, usePlayerState, usePreloadedVideoId } from '../player/contexts';
import { afterCurrentRecord, groupByListing } from '../player/queue';
import { useSettings } from '../settings/SettingsProvider';
import { colors, radii, spacing, type } from '../theme/tokens';

const ROW = 68;
const EDGE = 90;
const START_OPTIONS = [15, 30, 50] as const;
const ADVANCE_OPTIONS = [10, 20, 30] as const;

function Art({ item, size }: { item: QueueItem; size: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: radii.listArt,
        backgroundColor: colors.raised,
        overflow: 'hidden',
      }}
    >
      {item.thumb ? <Image source={item.thumb} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
    </View>
  );
}

function Mode({ label, on, onPress, testID }: { label: string; on: boolean; onPress: () => void; testID: string }) {
  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      style={[styles.mode, on ? { backgroundColor: colors.accent } : null]}
    >
      <Text maxFontSizeMultiplier={1.2} style={[styles.modeText, on ? { color: colors.onAccent } : null]}>
        {label}
      </Text>
    </Pressable>
  );
}

function Segments({
  label,
  options,
  value,
  suffix,
  onPick,
  testID,
}: {
  label: string;
  options: readonly number[];
  value: number;
  suffix: string;
  onPick: (v: number) => void;
  testID: string;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.skimLabel}>{label}</Text>
      <View style={styles.segments}>
        {options.map((o) => (
          <Pressable
            key={o}
            testID={`${testID}-${o}`}
            onPress={() => onPick(o)}
            accessibilityRole="button"
            accessibilityState={{ selected: value === o }}
            style={[styles.segment, value === o ? { backgroundColor: colors.accent } : null]}
          >
            <Text
              maxFontSizeMultiplier={1.2}
              style={[styles.segmentText, value === o ? { color: colors.onAccent } : null]}
            >
              {o}
              {suffix}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

interface QueueRecord {
  listingId: number;
  items: QueueItem[];
}

interface DragHandlers {
  start(index: number): void;
  move(index: number, dy: number, pageY: number): void;
  end(index: number): void;
}

const RecordRow = memo(function RecordRow({
  record,
  index,
  shift,
  dragY,
  dragging,
  preloaded,
  handlers,
}: {
  record: QueueRecord;
  index: number;
  shift: number;
  dragY: Animated.Value;
  dragging: boolean;
  preloaded: boolean;
  handlers: DragHandlers;
}) {
  const a = usePlayerActions();
  const first = record.items[0];
  const latest = useRef({ index, handlers });
  useEffect(() => {
    latest.current = { index, handlers };
  });
  // Handlers run on touch, not during render; they read refs only then.
  // eslint-disable-next-line react-hooks/refs
  const [pan] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => latest.current.handlers.start(latest.current.index),
      onPanResponderMove: (e, g) => latest.current.handlers.move(latest.current.index, g.dy, e.nativeEvent.pageY),
      onPanResponderRelease: () => latest.current.handlers.end(latest.current.index),
      onPanResponderTerminate: () => latest.current.handlers.end(latest.current.index),
    }),
  );
  const count = record.items.length;

  return (
    <Animated.View
      style={[
        styles.item,
        dragging
          ? [styles.itemDragging, { transform: [{ translateY: dragY }] }]
          : { transform: [{ translateY: shift }] },
      ]}
    >
      <Pressable
        style={styles.itemMain}
        testID={`queue-record-${record.listingId}`}
        onPress={() => a.jumpTo(first.key)}
        accessibilityRole="button"
        accessibilityLabel={`Play ${first.title}`}
      >
        <Art item={first} size={48} />
        <View style={styles.nowText}>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={styles.rowTitle}>
            {first.title}
          </Text>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={styles.rowSub}>
            {first.artist}
          </Text>
          <View style={styles.metaRow}>
            <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={styles.rowMeta}>
              {count} {count === 1 ? 'track' : 'tracks'}
            </Text>
            {preloaded ? (
              <Text maxFontSizeMultiplier={1.2} style={styles.preloaded} testID="queue-preloaded">
                Preloaded
              </Text>
            ) : null}
          </View>
        </View>
      </Pressable>
      <Pressable
        onPress={() => a.removeListing(record.listingId)}
        style={styles.icon}
        testID={`queue-remove-${record.listingId}`}
        accessibilityRole="button"
        accessibilityLabel={`Remove ${first.title} from queue`}
      >
        <Ionicons name="remove-circle-outline" size={22} color={colors.secondary} />
      </Pressable>
      <View
        {...pan.panHandlers}
        testID={`queue-drag-${record.listingId}`}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={`Reorder ${first.title}`}
        style={styles.handle}
      >
        <Ionicons name="reorder-three" size={24} color={colors.tertiary} />
      </View>
    </Animated.View>
  );
});

export default function Queue() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { items, index, current, playing, shuffle, repeat, skim, skimStartPercent, skimAdvanceSeconds, source } =
    usePlayerState();
  const a = usePlayerActions();
  const { update } = useSettings();
  const preloadedId = usePreloadedVideoId();

  const { thisRecord, records, totalRecords } = useMemo(() => {
    if (!current) return { thisRecord: [] as QueueItem[], records: [] as QueueRecord[], totalRecords: 0 };
    const end = afterCurrentRecord(items, index);
    const groups = groupByListing(items.slice(end)).map((g) => ({ listingId: g[0].listingId, items: g }));
    return {
      thisRecord: items.slice(index + 1, end),
      records: groups,
      totalRecords: groupByListing(items).length,
    };
  }, [items, index, current]);

  // Dragging a record: rows between its start and its target slide aside.
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const dragRef = useRef<{ from: number; to: number; startScroll: number; dy: number; pageY: number } | null>(null);
  const dragY = useRef(new Animated.Value(0)).current;
  const listRef = useRef<FlatList<QueueRecord>>(null);
  const scrollY = useRef(0);
  const box = useRef({ top: 0, bottom: 0 });
  const countRef = useRef(records.length);
  useEffect(() => {
    countRef.current = records.length;
  });
  const autoscroll = useRef<ReturnType<typeof setInterval> | null>(null);

  const update_ = useCallback(() => {
    const d = dragRef.current;
    if (!d) return;
    const total = d.dy + (scrollY.current - d.startScroll);
    dragY.setValue(total);
    const to = Math.max(0, Math.min(countRef.current - 1, Math.round(d.from + total / ROW)));
    if (to !== d.to) {
      d.to = to;
      setDrag({ from: d.from, to });
    }
  }, [dragY]);

  const stopAutoscroll = useCallback(() => {
    if (autoscroll.current) clearInterval(autoscroll.current);
    autoscroll.current = null;
  }, []);
  useEffect(() => stopAutoscroll, [stopAutoscroll]);

  const handlers = useMemo<DragHandlers>(
    () => ({
      start(from) {
        dragRef.current = { from, to: from, startScroll: scrollY.current, dy: 0, pageY: 0 };
        dragY.setValue(0);
        setDrag({ from, to: from });
        stopAutoscroll();
        autoscroll.current = setInterval(() => {
          const d = dragRef.current;
          if (!d) return;
          const speed = d.pageY < box.current.top + EDGE ? -14 : d.pageY > box.current.bottom - EDGE ? 14 : 0;
          if (speed === 0 || d.pageY === 0) return;
          const next = Math.max(0, scrollY.current + speed);
          listRef.current?.scrollToOffset({ offset: next, animated: false });
          scrollY.current = next;
          update_();
        }, 16);
      },
      move(_i, dy, pageY) {
        const d = dragRef.current;
        if (!d) return;
        d.dy = dy;
        d.pageY = pageY;
        update_();
      },
      end() {
        const d = dragRef.current;
        stopAutoscroll();
        dragRef.current = null;
        setDrag(null);
        dragY.setValue(0);
        if (d && d.to !== d.from) a.moveRecord(d.from, d.to);
      },
    }),
    [a, dragY, stopAutoscroll, update_],
  );

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollY.current = e.nativeEvent.contentOffset.y;
  };
  const onLayout = (e: LayoutChangeEvent) => {
    const { y, height } = e.nativeEvent.layout;
    box.current = { top: y, bottom: y + height };
  };

  const fromLine =
    totalRecords > 0
      ? `${source ? `From ${source} · ` : ''}${totalRecords} ${totalRecords === 1 ? 'record' : 'records'}`
      : null;

  // Nothing queued (e.g. the app restarted with Queue open): leave.
  useEffect(() => {
    if (current) return;
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [current, router]);

  const backRef = useRef(() => router.back());
  useEffect(() => {
    backRef.current = () => router.back();
  });
  // Handlers run on touch; they read refs only then.
  // eslint-disable-next-line react-hooks/refs
  const [dismissPan] = useState(() =>
    PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => g.dy > 8 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderRelease: (_e, g) => {
        if (g.dy > 60) backRef.current();
      },
    }),
  );

  const header = (
    <View>
      <View style={styles.top} {...dismissPan.panHandlers}>
        <Pressable
          onPress={() => router.back()}
          style={styles.icon}
          testID="queue-close"
          accessibilityRole="button"
          accessibilityLabel="Close queue"
        >
          <Ionicons name="chevron-down" size={28} color={colors.text} />
        </Pressable>
        <Text style={styles.topTitle}>Queue</Text>
        <View style={styles.icon} />
      </View>

      {current ? (
        <View style={styles.now}>
          <Art item={current} size={56} />
          <View style={styles.nowText}>
            <Text style={styles.nowLabel} maxFontSizeMultiplier={1.2}>
              {playing ? 'Now playing' : 'Paused'}
            </Text>
            <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={styles.rowTitle}>
              {current.video.title}
            </Text>
            <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={styles.rowSub}>
              {current.artist} · {current.title}
            </Text>
          </View>
        </View>
      ) : null}

      <Text style={styles.section}>Playing next</Text>
      <View style={styles.modes}>
        <Mode label="Shuffle" on={shuffle} testID="queue-shuffle" onPress={() => a.setShuffle(!shuffle)} />
        <Mode label="Repeat" on={repeat} testID="queue-repeat" onPress={() => a.setRepeat(!repeat)} />
        <Mode label="Skim" on={skim} testID="queue-skim" onPress={() => a.setSkim(!skim)} />
      </View>
      {skim ? (
        <View style={styles.skim}>
          <Segments
            label="Start at"
            options={START_OPTIONS}
            value={skimStartPercent}
            suffix="%"
            testID="queue-skim-start"
            onPick={(v) => update({ skimStartPercent: v })}
          />
          <Segments
            label="Advance after"
            options={ADVANCE_OPTIONS}
            value={skimAdvanceSeconds}
            suffix="s"
            testID="queue-skim-advance"
            onPick={(v) => update({ skimSeconds: v })}
          />
        </View>
      ) : null}

      {thisRecord.length > 0 ? (
        <>
          <Text style={styles.section}>This record</Text>
          {thisRecord.map((it) => (
            <Pressable
              key={it.key}
              onPress={() => a.jumpTo(it.key)}
              style={styles.track}
              testID={`queue-track-${it.key}`}
              accessibilityRole="button"
            >
              <Text style={styles.trackNo}>{it.trackIndex + 1}</Text>
              <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={styles.trackName}>
                {it.video.title}
              </Text>
              {preloadedId !== null && it.key === items[index + 1]?.key && it.video.id === preloadedId ? (
                <Text maxFontSizeMultiplier={1.2} style={styles.preloaded} testID="queue-preloaded">
                  Preloaded
                </Text>
              ) : null}
            </Pressable>
          ))}
        </>
      ) : null}

      <Text style={styles.upNext}>Up next · {records.length}</Text>
      {fromLine ? <Text style={styles.count}>{fromLine}</Text> : null}
    </View>
  );

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <ArtworkBackdrop thumb={current?.thumb ?? null} fadeTo={0.42} />
      <FlatList
        ref={listRef}
        data={records}
        keyExtractor={(r) => r.items[0].key}
        ListHeaderComponent={header}
        ListEmptyComponent={<Text style={styles.empty}>Queue is empty</Text>}
        contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xl }}
        scrollEnabled={drag === null}
        onScroll={onScroll}
        scrollEventThrottle={16}
        onLayout={onLayout}
        extraData={drag}
        renderItem={({ item, index: i }) => {
          let shift = 0;
          if (drag && i !== drag.from) {
            if (drag.from < drag.to && i > drag.from && i <= drag.to) shift = -ROW;
            else if (drag.from > drag.to && i >= drag.to && i < drag.from) shift = ROW;
          }
          return (
            <RecordRow
              record={item}
              index={i}
              shift={shift}
              dragY={dragY}
              dragging={drag?.from === i}
              preloaded={
                i === 0 &&
                thisRecord.length === 0 &&
                preloadedId !== null &&
                item.items[0].key === items[index + 1]?.key &&
                item.items[0].video.id === preloadedId
              }
              handlers={handlers}
            />
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
    paddingHorizontal: spacing.sm,
  },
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
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  preloaded: {
    ...type.caption,
    paddingHorizontal: 7,
    borderRadius: radii.chip,
    backgroundColor: colors.raised,
    color: colors.info,
    overflow: 'hidden',
  },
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
    minHeight: 44,
    borderRadius: radii.button,
    backgroundColor: 'rgba(255,255,255,0.12)',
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
  skimLabel: { ...type.secondary, color: colors.secondary },
  segments: { flexDirection: 'row', padding: 2, gap: 2, borderRadius: 10, backgroundColor: colors.raised },
  segment: { flex: 1, minHeight: 40, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  segmentText: { fontSize: 14, fontWeight: '600', color: colors.text },
  upNext: { ...type.section, color: colors.text, marginHorizontal: spacing.xl, marginTop: spacing.xxl - 4 },
  count: {
    ...type.caption,
    color: colors.secondary,
    marginHorizontal: spacing.xl,
    marginTop: 2,
    marginBottom: spacing.sm,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    height: ROW,
    paddingLeft: spacing.xl,
    paddingRight: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
  itemDragging: { zIndex: 10, elevation: 6, backgroundColor: colors.raised },
  itemMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md, minWidth: 0 },
  handle: { width: 44, height: 44, marginRight: spacing.xs, alignItems: 'center', justifyContent: 'center' },
  empty: { ...type.body, color: colors.secondary, textAlign: 'center', padding: 36 },
});
