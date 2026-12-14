import { Image } from 'expo-image';
import { memo } from 'react';
import { FlatList, Text, View } from 'react-native';

import type { Listing } from '../model/types';
import { colors, radii, spacing, type } from '../theme/tokens';

const price = (l: Listing) => {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: l.currency }).format(l.price);
  } catch {
    return `${l.price} ${l.currency}`;
  }
};

const Row = memo(function Row({ l }: { l: Listing }) {
  return (
    <View style={{ minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm }}>
      {l.thumb ? (
        <Image source={{ uri: l.thumb }} style={{ width: 48, height: 48, borderRadius: radii.listArt, backgroundColor: colors.raised }} />
      ) : (
        <View style={{ width: 48, height: 48, borderRadius: radii.listArt, backgroundColor: colors.raised }} />
      )}
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={[type.rowTitle, { color: colors.text }]}>
          {l.title}
        </Text>
        <Text numberOfLines={1} style={[type.secondary, { color: colors.secondary }]}>
          {l.artist}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={[type.rowTitle, { color: colors.text }]}>{price(l)}</Text>
        <Text style={[type.caption, { color: colors.tertiary }]}>
          {[l.mediaCondition, l.sleeveCondition].filter(Boolean).join(' / ')}
        </Text>
      </View>
    </View>
  );
});

/** A plain list of kept listings. Wave 2 replaces this with the filtered FlashList. */
export function SellerListingList({ listings, header }: { listings: Listing[]; header?: React.ReactElement }) {
  return (
    <FlatList
      data={listings}
      keyExtractor={(l) => String(l.id)}
      renderItem={({ item }) => <Row l={item} />}
      ListHeaderComponent={header}
      contentContainerStyle={{ paddingHorizontal: spacing.xl, paddingBottom: 120 }}
      initialNumToRender={12}
      windowSize={7}
    />
  );
}
