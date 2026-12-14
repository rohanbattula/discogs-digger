import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '../../auth/AuthContext';
import { perf } from '../../perf/perf';
import { useRenderTiming } from '../../perf/useRenderTiming';
import { colors, layout, spacing, type } from '../../theme/tokens';
import { FullScreenError } from '../../ui/FullScreenError';
import { parseRelease } from '../../ui/release';
import { ReleaseDetailSkeleton } from '../../ui/ReleaseDetailSkeleton';
import { ReleaseDetailView } from '../../ui/ReleaseDetailView';
import { useDelayedFlag } from '../../ui/useDelayedFlag';

export default function ReleaseScreen() {
  useRenderTiming('Release');
  const { id } = useLocalSearchParams<{ id: string }>();
  const releaseId = Number(id);
  const valid = Number.isInteger(releaseId) && releaseId > 0;
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { client } = useAuth();

  const query = useQuery({
    queryKey: ['release', releaseId],
    enabled: valid,
    staleTime: Infinity, // FR-7.1: fetched once, then cached in memory
    queryFn: async () =>
      parseRelease(await perf.time(`GET /releases/${releaseId}`, 'fetch', () => client.getJson(`/releases/${releaseId}`)), releaseId),
  });
  const showSkeleton = useDelayedFlag(150, query.isPending && valid);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  let body;
  if (!valid) {
    body = <FullScreenError title="Release not found" actionLabel="Back" onAction={back} />;
  } else if (query.data) {
    // Nothing to play with yet: wave 2 passes onPlayVideo and otherListings.
    body = <ReleaseDetailView release={query.data} />;
  } else if (query.isError) {
    body = <FullScreenError title="Couldn't load this release" actionLabel="Retry" busy={query.isFetching} onAction={() => void query.refetch()} />;
  } else {
    body = showSkeleton ? <ReleaseDetailSkeleton /> : null;
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Back"
        onPress={back}
        style={{ height: layout.minTouch, minWidth: layout.minTouch, paddingHorizontal: spacing.lg, justifyContent: 'center', alignSelf: 'flex-start' }}
      >
        <Text style={[type.body, { color: colors.accent }]}>Back</Text>
      </Pressable>
      {body}
    </View>
  );
}
