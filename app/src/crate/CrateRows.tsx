import { Image } from 'expo-image';
import { Pressable, Text, View } from 'react-native';

import type { CrateItem } from '../db';
import { formatConverted, formatPrice, type FxRates } from '../fx/rates';
import { colors, layout, radii, spacing, type } from '../theme/tokens';

function SmallButton({ label, onPress, a11y, tone = 'plain' }: { label: string; onPress: () => void; a11y: string; tone?: 'plain' | 'accent' }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      onPress={onPress}
      style={{
        minHeight: layout.minTouch,
        minWidth: layout.minTouch,
        paddingHorizontal: spacing.md,
        borderRadius: radii.chip,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: tone === 'accent' ? colors.accent : colors.raised,
      }}
    >
      <Text style={[type.secondary, { fontWeight: '600', color: tone === 'accent' ? colors.onAccent : colors.text }]}>{label}</Text>
    </Pressable>
  );
}

export function GroupHeader({
  seller,
  summary,
  onPlay,
  onOpen,
}: {
  seller: string;
  summary: string;
  onPlay: () => void;
  onOpen: () => void;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingTop: spacing.xl, paddingBottom: spacing.sm }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${seller}, open seller`} onPress={onOpen} style={{ flex: 1, minHeight: layout.minTouch, justifyContent: 'center' }}>
        <Text numberOfLines={1} style={[type.section, { color: colors.text }]}>
          {seller}
        </Text>
        <Text style={[type.caption, { color: colors.secondary }]}>{summary}</Text>
      </Pressable>
      <SmallButton label="Open" a11y={`Open ${seller}`} onPress={onOpen} />
      <SmallButton label="Play" a11y={`Play ${seller}'s records`} onPress={onPlay} />
    </View>
  );
}

export function CrateRow({
  item,
  unavailable,
  status,
  currency,
  rates,
  showSeller,
  onPressIn,
  onOpen,
  onBuy,
  onRemove,
}: {
  item: CrateItem;
  unavailable: boolean;
  status: string;
  currency: string;
  rates: FxRates | null;
  showSeller: boolean;
  onPressIn?: () => void;
  onOpen: () => void;
  onBuy: () => void;
  onRemove: () => void;
}) {
  const l = item.listing;
  const native = formatPrice(l.price, l.currency);
  const converted = l.currency.toUpperCase() === currency.toUpperCase() ? null : formatConverted(l.price, l.currency, currency, rates);
  const cond = [l.mediaCondition, l.sleeveCondition].filter(Boolean).join(' / ');
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 72, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.hairline }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${l.artist}, ${l.title}`}
        onPressIn={onPressIn}
        onPress={onOpen}
        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md, opacity: unavailable ? 0.5 : 1 }}
      >
        <Image source={l.thumb ? { uri: l.thumb } : undefined} style={{ width: 52, height: 52, borderRadius: radii.listArt, backgroundColor: colors.raised }} contentFit="cover" />
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={[type.rowTitle, { color: colors.text }]}>
            {l.title}
          </Text>
          <Text numberOfLines={1} style={[type.secondary, { color: colors.secondary }]}>
            {showSeller ? `${l.artist} · ${item.seller}` : l.artist}
          </Text>
          {unavailable ? (
            <Text numberOfLines={1} style={[type.caption, { color: colors.warning }]}>
              {status}
            </Text>
          ) : (
            // Prices keep their full width; the condition is what gives way when the line is short.
            <View style={{ flexDirection: 'row' }}>
              {!!cond && (
                <Text numberOfLines={1} style={[type.caption, { color: colors.tertiary, flexShrink: 1 }]}>
                  {cond}
                  {' · '}
                </Text>
              )}
              <Text style={[type.caption, { color: colors.tertiary, flexShrink: 0 }]}>
                {[native, converted].filter(Boolean).join(' · ')}
              </Text>
            </View>
          )}
        </View>
      </Pressable>
      {!unavailable && <SmallButton label="Buy" tone="accent" a11y={`Buy ${l.title}`} onPress={onBuy} />}
      <SmallButton label="Remove" a11y={`Remove ${l.title} from Crate`} onPress={onRemove} />
    </View>
  );
}
