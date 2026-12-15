import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '../../auth/AuthContext';
import { useBuy } from '../../browser/useBuy';
import { useData } from '../../sellers/SellersContext';
import { useCrate } from '../../sellers/hooks';
import { useWantlist } from '../../ui/useWantlist';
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
import { usePlayerActions } from '../../player';

/**
 * Plays a video of this release through one of the tracked copies, so the
 * player's Like, Pass and Buy have a listing to act on. Without a tracked
 * copy there is nothing to attach them to, so the play buttons are hidden.
 */
function videosOf(detail: ReleaseDetail) {
  return [
    ...detail.tracklist.flatMap((t) => (t.videoId ? [{ id: t.videoId, title: t.title }] : [])),
    ...detail.otherVideos.map((v) => ({ id: v.videoId, title: v.title })),
  ];
}

function playerFor(
  detail: ReleaseDetail,
  copies: Listing[],
  play: (listing: Listing, videoId: string) => void,
): ((videoId: string) => void) | undefined {
  const host = copies[0];
  if (!host) return undefined;
  const videos = videosOf(detail);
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
  const { store } = useData();

  const base = releaseQuery(client, releaseId, store);
  const query = useQuery({
    ...base,
    enabled: valid,
    // TanStack's signal cancels the request when the screen closes (NFR-11).
    queryFn: (ctx) => perf.time(`GET /releases/${releaseId}`, 'fetch', () => base.queryFn({ signal: ctx.signal })),
  });
  const { currency, rates } = useFx();
  const copies = useReleaseListings(releaseId);
  const otherListings = useMemo(
    () => [...copies].sort((a, b) => (convert(a.price, a.currency, currency, rates) ?? a.price) - (convert(b.price, b.currency, currency, rates) ?? b.price)),
    [copies, currency, rates],
  );
  const actions = usePlayerActions();
  const buy = useBuy();
  const toast = useToast();
  const username = (state.status === 'signedOut' ? '' : state.username) ?? '';
  const wantlist = useWantlist(releaseId, username);
  const cheapest = otherListings[0];
  const crate = useCrate();
  const crated = otherListings.filter((l) => crate.has(l.id));
  const toggleLike = cheapest
    ? () => {
        if (crated.length > 0) {
          crated.forEach((l) => void crate.remove(l.id));
          toast.show('Removed from Crate');
        } else {
          void crate.add(cheapest);
          toast.show('Added to Crate');
        }
      }
    : undefined;

  const showSkeleton = useDelayedFlag(150, query.isPending && valid);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  let body;
  if (!valid) {
    body = <FullScreenError title="Release not found" actionLabel="Back" onAction={back} />;
  } else if (query.data) {
    const playVideo = playerFor(query.data, otherListings, actions.playVideo);
    const firstVideo = videosOf(query.data)[0];
    body = (
      <ReleaseDetailView
        release={query.data}
        otherListings={otherListings}
        onPlayVideo={playVideo}
        onPlayAll={playVideo && firstVideo ? () => playVideo(firstVideo.id) : undefined}
        onBuyCheapest={cheapest ? () => buy(cheapest.id) : undefined}
        onBuyListing={buy}
        liked={crated.length > 0}
        onToggleLike={toggleLike}
        wanted={wantlist.wanted === true}
        onToggleWantlist={
          username
            ? () => {
                const adding = wantlist.wanted !== true;
                void wantlist.toggle().then((ok) => {
                  if (!ok) toast.show(adding ? "Couldn't add to wantlist" : "Couldn't remove from wantlist");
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
        onBuyCheapest={cheapest ? () => buy(cheapest.id) : undefined}
        onBuyListing={buy}
        liked={crated.length > 0}
        onToggleLike={toggleLike}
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
        testID="release-back"
        accessibilityRole="button"
        accessibilityLabel="Back"
        onPress={back}
        style={{ height: layout.minTouch, minWidth: layout.minTouch, paddingHorizontal: spacing.lg, justifyContent: 'center', alignSelf: 'flex-start' }}
      >
        <Text style={[type.body, { color: colors.accent }]}>Back</Text>
      </Pressable>
      {!!cheapest && (
        <Text pointerEvents="none" numberOfLines={1} style={[type.rowTitle, { color: colors.text, position: 'absolute', top: insets.top, left: 80, right: 80, lineHeight: layout.minTouch, textAlign: 'center' }]}>
          {cheapest.seller}
        </Text>
      )}
      {body}
    </View>
  );
}
