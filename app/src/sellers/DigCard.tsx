import { Image } from 'expo-image';
import { memo, useMemo } from 'react';
import { Pressable, Text, View } from 'react-native';

import type { Dig } from '../db';
import { applyFilters, deserializeFilters, prepare, type FilterContext } from '../filters';
import { heardReleaseIdsFor } from '../listings/format';
import { colors, radii, type } from '../theme/tokens';
import { formatCount } from './format';
import { useSellerListings } from './hooks';

export const DIG_CARD_WIDTH = 160;

interface Props {
  dig: Dig;
  /** What the filters need besides the listings; the same for every card, so Home reads it once. */
  context: Pick<FilterContext, 'passedReleaseIds' | 'rates' | 'currency'> & { heardListingIds: ReadonlySet<number> };
  onOpen(): void;
  onDelete(): void;
}

/** A saved Dig: a 2 by 2 mosaic of its first sleeves, its name, seller and record count (Home.dc.html). */
export const DigCard = memo(function DigCard({ dig, context, onOpen, onDelete }: Props) {
  const { listings } = useSellerListings(dig.seller);
  const filters = useMemo(
    () => deserializeFilters(typeof dig.filters === 'string' ? dig.filters : JSON.stringify(dig.filters)),
    [dig.filters],
  );
  const prepared = useMemo(() => prepare(listings), [listings]);
  const results = useMemo(
    () =>
      applyFilters(prepared, filters, {
        passedReleaseIds: context.passedReleaseIds,
        lastVisitAt: null,
        rates: context.rates,
        currency: context.currency,
        heardReleaseIds: heardReleaseIdsFor(listings, context.heardListingIds),
      }),
    [prepared, filters, listings, context],
  );
  const count = `${formatCount(results.length)} ${results.length === 1 ? 'record' : 'records'}`;
  const cells = results.slice(0, 4);

  return (
    <Pressable
      testID={`dig-${dig.id}`}
      accessibilityRole="button"
      accessibilityLabel={`${dig.name}, ${dig.seller}, ${count}`}
      accessibilityHint="Long press to delete"
      onPress={onOpen}
      onLongPress={onDelete}
      style={{ width: DIG_CARD_WIDTH, gap: 2 }}
    >
      <View
        style={{
          width: DIG_CARD_WIDTH,
          height: DIG_CARD_WIDTH,
          borderRadius: radii.card,
          overflow: 'hidden',
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap: 2,
          backgroundColor: colors.bg,
          marginBottom: 8,
        }}
      >
        {[0, 1, 2, 3].map((i) => {
          const thumb = cells[i]?.thumb;
          return (
            <Image
              key={i}
              source={thumb ? { uri: thumb } : undefined}
              recyclingKey={String(cells[i]?.id ?? i)}
              style={{ width: (DIG_CARD_WIDTH - 2) / 2, height: (DIG_CARD_WIDTH - 2) / 2, backgroundColor: colors.raised }}
            />
          );
        })}
      </View>
      <Text numberOfLines={2} style={[type.rowTitle, { color: colors.text }]}>
        {dig.name}
      </Text>
      <Text numberOfLines={1} style={[type.secondary, { color: colors.secondary }]}>
        {dig.seller}
      </Text>
      <Text style={[type.caption, { color: colors.tertiary }]}>{count}</Text>
    </Pressable>
  );
});
