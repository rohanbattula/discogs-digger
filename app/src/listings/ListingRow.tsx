import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { memo, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import ReanimatedSwipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';

import { formatConverted, formatPrice, type FxRates } from '../fx';
import type { Listing } from '../model/types';
import { colors, radii, spacing, type } from '../theme/tokens';
import { SkeletonArtwork, SkeletonChip, SkeletonText } from '../ui/Skeleton';
import { conditionLine, isNewSince, metaLine, metaParts, styleChips } from './format';

/** Fixed list row height (FR-8.2). */
export const ROW_HEIGHT = 92;
export const GRID_GAP = spacing.md;
/** Title, artist and price lines under a grid cell's artwork, each with a fixed line height. */
const GRID_TEXT_HEIGHT = 6 + 20 + 17 + 17;

/** Fixed height of a grid cell (FR-8.1): artwork plus the three text lines, so cells never reflow as data fills in. */
export function gridCellHeight(cellWidth: number): number {
  return cellWidth + GRID_TEXT_HEIGHT;
}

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
  // At most two, and each shrinks with an ellipsis, so a chip never clips at the row's edge.
  const chips = styleChips(listing, 2);
  return (
    <View style={{ flexDirection: 'row', gap: 6, height: 20, alignItems: 'center', overflow: 'hidden' }}>
      {chips.map((s) => (
        <View key={s} style={{ flexShrink: 1, paddingHorizontal: 8, height: 18, borderRadius: radii.chip, backgroundColor: colors.raised, justifyContent: 'center' }}>
          <Text numberOfLines={1} style={[type.tabLabel, { color: colors.secondary }]}>
            {s}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** Narrowest the label may get (about six characters) before it is dropped instead of shown as a sliver. */
const MIN_LABEL_WIDTH = 44;

/** "Label · cat# · year · format": the label shrinks first, then disappears, so the rest stays readable. */
function Meta({ listing }: { listing: Listing }) {
  const { label, rest } = metaParts(listing);
  const [hideLabel, setHideLabel] = useState(false);
  const width = useRef(0);
  const showLabel = !!label && !hideLabel;
  return (
    <View
      accessibilityLabel={metaLine(listing)}
      style={{ flexDirection: 'row', overflow: 'hidden' }}
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width;
        if (w !== width.current) {
          width.current = w;
          setHideLabel(false);
        }
      }}
    >
      {showLabel ? (
        <Text
          numberOfLines={1}
          style={[type.caption, { flexShrink: 1, color: colors.tertiary }]}
          onLayout={(e) => {
            if (e.nativeEvent.layout.width < Math.min(MIN_LABEL_WIDTH, label.length * 7)) setHideLabel(true);
          }}
        >
          {label}
        </Text>
      ) : null}
      {rest ? (
        <Text numberOfLines={1} style={[type.caption, { flexShrink: showLabel ? 0 : 1, color: colors.tertiary }]}>
          {showLabel ? ' · ' : ''}
          {rest}
        </Text>
      ) : null}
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

function SwipeAction({
  label,
  color,
  textColor,
  onPress,
  testID,
}: {
  label: string;
  color: string;
  textColor: string;
  onPress(): void;
  testID: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{ width: 84, backgroundColor: color, justifyContent: 'center', alignItems: 'center' }}
    >
      <Text style={[type.rowTitle, { color: textColor }]}>{label}</Text>
    </Pressable>
  );
}

/** The one row whose swipe actions are showing; opening another, scrolling or leaving the screen closes it. */
let openRow: { id: number; close(): void } | null = null;

export function closeOpenRow(): void {
  openRow?.close();
  openRow = null;
}

function ListRow(p: ListingRowProps) {
  const { listing: l } = p;
  const swipe = useRef<SwipeableMethods>(null);
  const isOpen = useRef(false);
  const prices = priceLines(l, p.currency, p.rates);
  const isNew = isNewSince(l.firstSeenAt, p.lastVisitAt);

  // FlashList recycles this component for other listings: a new listing never starts open.
  useEffect(() => {
    isOpen.current = false;
    swipe.current?.close();
  }, [l.id]);
  useEffect(
    () => () => {
      if (openRow?.id === l.id) openRow = null;
    },
    [l.id],
  );

  // A reveal commits on tapping its button, then closes; it never acts on its own.
  const commit = (action: 'like' | 'pass') => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    swipe.current?.close();
    if (action === 'like') p.onLike(l);
    else p.onPass(l);
  };

  const a11yLabel = [l.artist, l.title, prices.own, conditionLine(l), isNew ? 'new' : null, p.heard ? 'heard' : null, l.noAudio ? 'no audio' : null, p.liked ? 'in your Crate' : null]
    .filter(Boolean)
    .join(', ');

  return (
    <ReanimatedSwipeable
      ref={swipe}
      friction={1}
      overshootLeft={false}
      overshootRight={false}
      leftThreshold={40}
      rightThreshold={40}
      onSwipeableWillOpen={() => {
        if (openRow && openRow.id !== l.id) openRow.close();
        openRow = { id: l.id, close: () => swipe.current?.close() };
      }}
      onSwipeableOpen={() => {
        isOpen.current = true;
      }}
      onSwipeableClose={() => {
        isOpen.current = false;
        if (openRow?.id === l.id) openRow = null;
      }}
      renderLeftActions={() => (
        <SwipeAction
          testID={`row-crate-${l.id}`}
          label={p.liked ? 'Uncrate' : 'Crate'}
          color={colors.accent}
          textColor={colors.onAccent}
          onPress={() => commit('like')}
        />
      )}
      renderRightActions={() => (
        <SwipeAction testID={`row-pass-${l.id}`} label="Pass" color="#3A3A40" textColor={colors.text} onPress={() => commit('pass')} />
      )}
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
        onPress={() => {
          // Tapping an open row closes it instead of opening the release.
          if (isOpen.current) swipe.current?.close();
          else p.onPress(l);
        }}
        onPressIn={() => p.onPressIn?.(l)}
        style={{
          height: ROW_HEIGHT,
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.md,
          paddingHorizontal: spacing.xl,
          backgroundColor: colors.bg,
          borderBottomWidth: 1,
          borderBottomColor: colors.hairline,
        }}
      >
        {/* Only the content dims: the row itself stays opaque so swipe actions never show through at rest. */}
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md, opacity: p.heard ? 0.5 : 1 }}>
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
          {l.release ? (
            <Meta listing={l} />
          ) : null}
          <Chips listing={l} />
        </View>
        <View style={{ alignItems: 'flex-end', gap: 2, minWidth: 64 }}>
          <Text style={[type.rowTitle, { color: colors.text }]}>{prices.own}</Text>
          {prices.converted ? <Text style={[type.caption, { color: colors.tertiary }]}>{prices.converted}</Text> : null}
          <Text style={[type.caption, { color: colors.secondary }]}>{conditionLine(l)}</Text>
        </View>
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
        Alert.alert(l.title, l.artist, [
          { text: p.liked ? 'Remove from Crate' : 'Add to Crate', onPress: () => p.onLike(l) },
          { text: 'Pass', style: 'destructive', onPress: () => p.onPass(l) },
          { text: 'Cancel', style: 'cancel' },
        ]);
      }}
      style={{ width: size, height: gridCellHeight(size), marginBottom: GRID_GAP, opacity: p.heard ? 0.5 : 1 }}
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
      <Text numberOfLines={1} style={[type.secondary, { marginTop: 6, lineHeight: 20, color: p.playing ? colors.accent : colors.text, fontWeight: '600' }]}>
        {l.title}
      </Text>
      <Text numberOfLines={1} style={[type.caption, { lineHeight: 17, color: colors.secondary }]}>
        {l.artist}
      </Text>
      <Text numberOfLines={1} style={[type.caption, { lineHeight: 17, color: colors.tertiary }]}>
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

/** A grid cell's placeholder, the same size as the real cell (FR-8.1, FR-8.2). */
export function GridCellSkeleton({ cellWidth }: { cellWidth: number }) {
  return (
    <View style={{ width: cellWidth, height: gridCellHeight(cellWidth), marginBottom: GRID_GAP }}>
      <SkeletonArtwork size={cellWidth} />
      <View style={{ marginTop: 6, gap: 3 }}>
        <SkeletonText width={cellWidth * 0.8} lineHeight={16} />
        <SkeletonText width={cellWidth * 0.55} lineHeight={13} />
        <SkeletonText width={cellWidth * 0.4} lineHeight={13} />
      </View>
    </View>
  );
}

/** Two columns of grid placeholders. */
export function GridSkeleton({ cellWidth, rows = 3 }: { cellWidth: number; rows?: number }) {
  return (
    <View>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: spacing.xl }}>
          <GridCellSkeleton cellWidth={cellWidth} />
          <GridCellSkeleton cellWidth={cellWidth} />
        </View>
      ))}
    </View>
  );
}
