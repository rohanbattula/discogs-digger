import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '../../components/Button';
import { useRenderTiming } from '../../perf/useRenderTiming';
import { useSeller, useSellerListings, useSync } from '../../sellers/hooks';
import { SellerListingList } from '../../sellers/SellerListingList';
import { SellerSyncHeader } from '../../sellers/SellerSyncHeader';
import { colors, spacing, type } from '../../theme/tokens';
import { EmptyState } from '../../ui';

export default function SellerScreen() {
  useRenderTiming('Seller');
  const { username } = useLocalSearchParams<{ username: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const seller = useSeller(username);
  const { listings } = useSellerListings(username);
  const sync = useSync(username);
  const found = seller !== null;
  const { refreshIfStale } = sync;

  // Open from the cache, refresh in the background when it is over 24h old (FR-3.6).
  useEffect(() => {
    if (seller) refreshIfStale(seller);
    // Only on opening: later seller updates come from the sync itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [found]);

  const header = seller ? (
    <View style={{ paddingBottom: spacing.lg }}>
      <SellerSyncHeader
        seller={seller}
        progress={sync.progress}
        onCancel={sync.cancel}
        onResume={() => sync.start('auto')}
        onRetry={() => sync.start('auto')}
        onFullRefresh={() => sync.fullRefresh()}
      />
    </View>
  ) : null;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top }}>
      <View style={{ paddingHorizontal: spacing.md }}>
        <Button variant="plain" label="Home" onPress={() => router.back()} />
      </View>
      <Text
        accessibilityRole="header"
        numberOfLines={1}
        style={[type.largeTitle, { color: colors.text, paddingHorizontal: spacing.xl, paddingBottom: spacing.md }]}
      >
        {seller?.username ?? username}
      </Text>
      {seller ? (
        <SellerListingList listings={listings} header={header ?? undefined} />
      ) : (
        <EmptyState message="Seller not found" actionLabel="Back to Home" onAction={() => router.back()} />
      )}
    </View>
  );
}
