import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '../../auth/AuthContext';
import { addToWantlist } from '../../discogs/client';
import { convert } from '../../fx/rates';
import { useFx } from '../../fx';
import type { Listing } from '../../model/types';
import { perf } from '../../perf/perf';
import { useRenderTiming } from '../../perf/useRenderTiming';
import { colors, layout, spacing, type } from '../../theme/tokens';
import { FullScreenError } from '../../ui/FullScreenError';
import { emptyRelease, knownRelease, releaseQuery, type ReleaseDetail } from '../../ui/release';
import { ReleaseDetailSkeleton } from '../../ui/ReleaseDetailSkeleton';
import { ReleaseDetailView } from '../../ui/ReleaseDetailView';
import { useDelayedFlag } from '../../ui/useDelayedFlag';
import { useToast } from '../../ui/ToastProvider';
import { useReleaseListings } from '../../wiring';
import { usePlayerActions, useTriage } from '../../player';

/**
 * Plays a video of this release through one of the tracked copies, so the
 * player's Like, Pass and Buy have a listing to act on. Without a tracked
 * copy there is nothing to attach them to, so the play buttons are hidden.
 */
function playerFor(
  detail: ReleaseDetail,
  copies: Listing[],
  play: (listing: Listing, videoId: string) => void,
): ((videoId: string) => void) | undefined {
  const host = copies[0];
  if (!host) return undefined;
  const videos = [
    ...detail.tracklist.flatMap((t) => (t.videoId ? [{ id: t.videoId, title: t.title }] : [])),
    ...detail.otherVideos.map((v) => ({ id: v.videoId, title: v.title })),
  ];
  return (videoId) => {
    const own = copies.find((l) => l.release?.videos.some((v) => v.id === videoId));
    if (own) return play(own, videoId);
    if (host.release) play({ ...host, release: { ...host.release, videos } }, videoId);
    else play({ ...host, release: { id: host.releaseId, year: null, country: null, labels: [], styles: [], formatDescriptions: [], videos, masterId: null } }, videoId);
  };
}

export default function ReleaseScreen() {
  useRenderTiming('Release');
  const { id } = useLocalSearchParams<{ id: string }>();
  const releaseId = Number(id);
  const valid = Number.isInteger(releaseId) && releaseId > 0;
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { client, state } = useAuth();

  const base = releaseQuery(client, releaseId);
  const query = useQuery({
    ...base,
    enabled: valid,
    queryFn: () => perf.time(`GET /releases/${releaseId}`, 'fetch', base.queryFn),
  });
  const { currency, rates } = useFx();
  const copies = useReleaseListings(releaseId);
  const otherListings = useMemo(
    () => [...copies].sort((a, b) => (convert(a.price, a.currency, currency, rates) ?? a.price) - (convert(b.price, b.currency, currency, rates) ?? b.price)),
    [copies, currency, rates],
  );
  const actions = usePlayerActions();
  const triage = useTriage();
  const toast = useToast();
  const username = state.status === 'signedOut' ? '' : state.username;
  const [wanted, setWanted] = useState(false);

  const showSkeleton = useDelayedFlag(150, query.isPending && valid);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  let body;
  if (!valid) {
    body = <FullScreenError title="Release not found" actionLabel="Back" onAction={back} />;
  } else if (query.data) {
    const playVideo = playerFor(query.data, otherListings, actions.playVideo);
    body = (
      <ReleaseDetailView
        release={query.data}
        otherListings={otherListings}
        onPlayVideo={playVideo}
        onBuyListing={triage.buy}
        wanted={wanted}
        onAddToWantlist={
          username
            ? () => {
                setWanted(true); // optimistic (NFR-8.3)
                addToWantlist(client, username, releaseId).catch(() => {
                  setWanted(false);
                  toast.show("Couldn't add to wantlist");
                });
              }
            : undefined
        }
      />
    );
  } else if (query.isError || otherListings.length > 0) {
    // Show what is already known; the sections that need Discogs say so inline (FR-8.8).
    body = (
      <ReleaseDetailView
        release={otherListings[0] ? knownRelease(otherListings[0]) : emptyRelease(releaseId)}
        otherListings={otherListings}
        onBuyListing={triage.buy}
        status={query.isError ? 'error' : 'loading'}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    );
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
