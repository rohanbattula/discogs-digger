import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { memo, useCallback, useRef } from 'react';
import { Pressable, Text, View } from 'react-native';
import ReanimatedSwipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';

import { formatConverted, formatPrice, type FxRates } from '../fx';
import type { Listing } from '../model/types';
import { colors, layout, radii, spacing, type } from '../theme/tokens';
import { SkeletonChip } from '../ui/Skeleton';
import { conditionLine, isNewSince, styleChips } from './format';

/** Fixed list row height (FR-8.2). */
export const ROW_HEIGHT = 92;
export const GRID_GAP = spacing.md;

export interface RowCallbacks {
  onPress(listing: Listing): void;
  onPressIn?(listing: Listing): void;
  /** Toggles the Crate (Like == add to Crate). */
  onLike(listing: Listing): void;
  onPass(listing: Listing): void;
}

export interface ListingRowProps extends RowCallbacks {
  listing: Listing;
  currency: string;
  rates: FxRates | null;
  lastVisitAt: string | null;
  heard: boolean;
  liked: boolean;
  /** This listing is the one playing now. */
  playing: boolean;
  variant?: 'list' | 'grid';
  /** Grid cell width. */
  cellWidth?: number;
}

function Chips({ listing }: { listing: Listing }) {
  if (!listing.release) {
    return (
      <View style={{ flexDirection: 'row', gap: 6, height: 20, alignItems: 'center' }}>
        <SkeletonChip width={52} height={16} />
        <SkeletonChip width={64} height={16} />
      </View>
    );
  }
  const chips = styleChips(listing);
  return (
    <View style={{ flexDirection: 'row', gap: 6, height: 20, alignItems: 'center', overflow: 'hidden' }}>
      {chips.map((s) => (
        <View key={s} style={{ paddingHorizontal: 8, height: 18, borderRadius: radii.chip, backgroundColor: colors.raised, justifyContent: 'center' }}>
          <Text numberOfLines={1} style={[type.tabLabel, { color: colors.secondary }]}>
            {s}
          </Text>
        </View>
      ))}
    </View>
  );
}

function Badge({ label, tone }: { label: string; tone: 'accent' | 'quiet' }) {
  return (
    <View
      style={{
        paddingHorizontal: 6,
        height: 16,
        borderRadius: 4,
        justifyContent: 'center',
        backgroundColor: tone === 'accent' ? colors.accent : colors.raised,
      }}
    >
      <Text style={[type.tabLabel, { fontSize: 10, color: tone === 'accent' ? colors.onAccent : colors.tertiary }]}>{label}</Text>
    </View>
  );
}

function priceLines(l: Listing, currency: string, rates: FxRates | null) {
  const own = formatPrice(l.price, l.currency);
  const converted = l.currency.toUpperCase() === currency.toUpperCase() ? null : formatConverted(l.price, l.currency, currency, rates);
  return { own, converted: converted && converted !== own ? converted : null };
}

function SwipeAction({ label, color, textColor, align }: { label: string; color: string; textColor: string; align: 'left' | 'right' }) {
  return (
    <View
      style={{
        width: 96,
        backgroundColor: color,
        justifyContent: 'center',
        alignItems: align === 'left' ? 'flex-start' : 'flex-end',
        paddingHorizontal: spacing.lg,
      }}
    >
      <Text style={[type.rowTitle, { color: textColor }]}>{label}</Text>
    </View>
  );
}

function ListRow(p: ListingRowProps) {
  const { listing: l } = p;
  const swipe = useRef<SwipeableMethods>(null);
  const prices = priceLines(l, p.currency, p.rates);
  const isNew = isNewSince(l.firstSeenAt, p.lastVisitAt);

  const onOpen = useCallback(
    (direction: 'left' | 'right') => {
      // 'left' means the left actions opened, i.e. the row was swiped right.
      if (direction === 'left') {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        p.onLike(l);
        swipe.current?.close();
      } else {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        p.onPass(l);
        swipe.current?.close();
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [l, p.onLike, p.onPass],
  );

  const a11yLabel = [l.artist, l.title, prices.own, conditionLine(l), isNew ? 'new' : null, p.heard ? 'heard' : null, l.noAudio ? 'no audio' : null, p.liked ? 'in your Crate' : null]
    .filter(Boolean)
    .join(', ');

  return (
    <ReanimatedSwipeable
      ref={swipe}
      friction={2}
      overshootLeft={false}
      overshootRight={false}
      leftThreshold={72}
      rightThreshold={72}
      onSwipeableOpen={onOpen}
      renderLeftActions={() => (
        <SwipeAction label={p.liked ? 'Uncrate' : 'Crate'} color={colors.accent} textColor={colors.onAccent} align="left" />
      )}
      renderRightActions={() => <SwipeAction label="Pass" color={colors.raised} textColor={colors.text} align="right" />}
    >
      <Pressable
        testID={`listing-row-${l.id}`}
        accessibilityRole="button"
        accessibilityLabel={a11yLabel}
        accessibilityActions={[
          { name: 'like', label: p.liked ? 'Remove from Crate' : 'Add to Crate' },
          { name: 'pass', label: 'Pass' },
        ]}
        onAccessibilityAction={(e) => (e.nativeEvent.actionName === 'like' ? p.onLike(l) : p.onPass(l))}
        onPress={() => p.onPress(l)}
        onPressIn={() => p.onPressIn?.(l)}
        style={{
          height: ROW_HEIGHT,
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.md,
          paddingHorizontal: spacing.xl,
          backgroundColor: colors.bg,
          opacity: p.heard ? 0.5 : 1,
          borderBottomWidth: 1,
          borderBottomColor: colors.hairline,
        }}
      >
        <View>
          <Image
            source={l.thumb ? { uri: l.thumb } : undefined}
            transition={150}
            recyclingKey={String(l.id)}
            style={{ width: 64, height: 64, borderRadius: radii.listArt, backgroundColor: colors.raised }}
          />
          {p.playing ? (
            <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 3, backgroundColor: colors.accent, borderRadius: 2 }} />
          ) : null}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text numberOfLines={1} style={[type.secondary, { flexShrink: 1, color: colors.secondary }]}>
              {l.artist}
            </Text>
            {isNew ? <Badge label="NEW" tone="accent" /> : null}
            {l.noAudio ? <Badge label="No audio" tone="quiet" /> : null}
          </View>
          <Text numberOfLines={1} style={[type.rowTitle, { color: p.playing ? colors.accent : colors.text }]}>
            {l.title}
          </Text>
          <Chips listing={l} />
        </View>
        <View style={{ alignItems: 'flex-end', gap: 2, minWidth: 64 }}>
          <Text style={[type.rowTitle, { color: colors.text }]}>{prices.own}</Text>
          {prices.converted ? <Text style={[type.caption, { color: colors.tertiary }]}>{prices.converted}</Text> : null}
          <Text style={[type.caption, { color: colors.secondary }]}>{conditionLine(l)}</Text>
        </View>
        {p.liked ? <View style={{ position: 'absolute', top: 0, right: 0, width: 8, height: 8, backgroundColor: colors.accent }} /> : null}
      </Pressable>
    </ReanimatedSwipeable>
  );
}

function GridCell(p: ListingRowProps) {
  const { listing: l } = p;
  const size = p.cellWidth ?? 160;
  const prices = priceLines(l, p.currency, p.rates);
  const isNew = isNewSince(l.firstSeenAt, p.lastVisitAt);
  return (
    <Pressable
      testID={`listing-cell-${l.id}`}
      accessibilityRole="button"
      accessibilityLabel={`${l.artist}, ${l.title}, ${prices.own}`}
      accessibilityActions={[
        { name: 'like', label: p.liked ? 'Remove from Crate' : 'Add to Crate' },
        { name: 'pass', label: 'Pass' },
      ]}
      onAccessibilityAction={(e) => (e.nativeEvent.actionName === 'like' ? p.onLike(l) : p.onPass(l))}
      onPress={() => p.onPress(l)}
      onPressIn={() => p.onPressIn?.(l)}
      onLongPress={() => {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        p.onLike(l);
      }}
      style={{ width: size, marginBottom: GRID_GAP, opacity: p.heard ? 0.5 : 1 }}
    >
      <Image
        source={l.thumb ? { uri: l.thumb } : undefined}
        transition={150}
        recyclingKey={String(l.id)}
        style={{ width: size, height: size, borderRadius: radii.gridArt, backgroundColor: colors.raised }}
      />
      <View style={{ position: 'absolute', top: 6, left: 6, flexDirection: 'row', gap: 4 }}>
        {isNew ? <Badge label="NEW" tone="accent" /> : null}
        {l.noAudio ? <Badge label="No audio" tone="quiet" /> : null}
      </View>
      {p.liked ? (
        <View style={{ position: 'absolute', top: 6, right: 6 }}>
          <Badge label="Crate" tone="accent" />
        </View>
      ) : null}
      <Text numberOfLines={1} style={[type.secondary, { marginTop: 6, color: p.playing ? colors.accent : colors.text, fontWeight: '600' }]}>
        {l.title}
      </Text>
      <Text numberOfLines={1} style={[type.caption, { color: colors.secondary }]}>
        {l.artist}
      </Text>
      <Text numberOfLines={1} style={[type.caption, { color: colors.tertiary, minHeight: layout.minTouch / 2 }]}>
        {prices.converted ?? prices.own} · {conditionLine(l)}
      </Text>
    </Pressable>
  );
}

/** Re-renders only when its listing, the user's currency or rates, or its flags change. Callbacks must be stable. */
export const ListingRow = memo(
  function ListingRow(p: ListingRowProps) {
    return p.variant === 'grid' ? <GridCell {...p} /> : <ListRow {...p} />;
  },
  (a, b) =>
    a.listing === b.listing &&
    a.currency === b.currency &&
    a.rates === b.rates &&
    a.lastVisitAt === b.lastVisitAt &&
    a.heard === b.heard &&
    a.liked === b.liked &&
    a.playing === b.playing &&
    a.variant === b.variant &&
    a.cellWidth === b.cellWidth &&
    a.onPress === b.onPress &&
    a.onLike === b.onLike &&
    a.onPass === b.onPass &&
    a.onPressIn === b.onPressIn,
);

/** Skeleton rows shown before the first listings arrive (FR-8.6). */
export function ListingRowSkeleton() {
  return (
    <View style={{ height: ROW_HEIGHT, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.xl }}>
      <View style={{ width: 64, height: 64, borderRadius: radii.listArt, backgroundColor: colors.raised }} />
      <View style={{ flex: 1, gap: 8 }}>
        <SkeletonChip width={90} height={12} />
        <SkeletonChip width={160} height={14} />
        <SkeletonChip width={110} height={14} />
      </View>
    </View>
  );
}
