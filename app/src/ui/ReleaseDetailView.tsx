import { Image } from 'expo-image';
import { useState } from 'react';
import { FlatList, Linking, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';

import { colors, layout, radii, spacing, type } from '../theme/tokens';
import { formatConverted } from '../fx/rates';
import { useFx } from '../fx';
import { useMiniPlayerInset } from '../player/inset';
import type { Listing } from '../model/types';
import { InlineError } from './InlineError';
import { conditionText, type ReleaseDetail } from './release';
import { Skeleton } from './Skeleton';

const ART = 300;
const GAP = 12;

interface Props {
  release: ReleaseDetail;
  /** Wave 2 wires this to the player. Play buttons are hidden while it is absent. */
  onPlayVideo?: (videoId: string) => void;
  /** Copies at the user's other sellers (FR-7.2). */
  otherListings?: Listing[];
  onBuyListing?: (listingId: number) => void;
  /** FR-5.3: plays every video of the release; hidden while absent. */
  onPlayAll?: () => void;
  /** Buys the cheapest copy at the user's sellers (FR-6.4); hidden while absent. */
  onBuyCheapest?: () => void;
  /** FR-6.7; the button is hidden while this is absent. It adds or removes. */
  onToggleWantlist?: () => void;
  wanted?: boolean;
  /**
   * 'loading' and 'error' mean `release` holds only what was already known
   * (header, a thumbnail). The artwork and tracklist show a placeholder or
   * an inline error with Retry for what is missing (FR-8.8).
   */
  status?: 'ready' | 'loading' | 'error';
  onRetry?: () => void;
  retrying?: boolean;
}

function Chip({ label }: { label: string }) {
  return (
    <Text style={[type.caption, { color: colors.text, backgroundColor: colors.raised, paddingHorizontal: 10, lineHeight: 24, borderRadius: radii.chip, overflow: 'hidden' }]}>
      {label}
    </Text>
  );
}

function Gallery({ images, status, onRetry, retrying }: { images: string[]; status: 'ready' | 'loading' | 'error'; onRetry?: () => void; retrying?: boolean }) {
  const { width } = useWindowDimensions();
  const [page, setPage] = useState(0);
  const side = (width - ART) / 2;
  if (images.length === 0) {
    return (
      <View style={{ marginTop: spacing.sm, alignSelf: 'center', width: ART, height: ART, borderRadius: radii.gridArt, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
        {status === 'error' && onRetry ? <InlineError message="Couldn't load artwork" onRetry={onRetry} busy={retrying} /> : null}
      </View>
    );
  }
  return (
    <View>
      <FlatList
        horizontal
        data={images}
        keyExtractor={(u) => u}
        showsHorizontalScrollIndicator={false}
        snapToInterval={ART + GAP}
        decelerationRate="fast"
        contentContainerStyle={{ paddingHorizontal: side, gap: GAP, paddingTop: spacing.sm }}
        onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / (ART + GAP)))}
        renderItem={({ item, index }) => (
          <Image
            source={{ uri: item }}
            accessibilityLabel={`Artwork ${index + 1} of ${images.length}`}
            contentFit="cover"
            transition={150}
            style={{ width: ART, height: ART, borderRadius: radii.gridArt, backgroundColor: colors.raised }}
          />
        )}
      />
      {status === 'error' && onRetry && (
        <View style={{ alignItems: 'center' }}>
          <InlineError message="Couldn't load artwork" onRetry={onRetry} busy={retrying} />
        </View>
      )}
      {images.length > 1 && (
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: spacing.md }}>
          {images.map((u, i) => (
            <View key={u} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: i === page ? colors.text : '#3A3A40' }} />
          ))}
        </View>
      )}
    </View>
  );
}

function ActionButton({ label, onPress, primary, testID, accessibilityLabel }: { label: string; onPress: () => void; primary?: boolean; testID: string; accessibilityLabel?: string }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      style={{ minHeight: layout.minTouch, minWidth: 96, paddingHorizontal: spacing.lg, borderRadius: radii.button, alignItems: 'center', justifyContent: 'center', backgroundColor: primary ? colors.accent : colors.raised }}
    >
      <Text style={[type.rowTitle, { color: primary ? colors.onAccent : colors.text }]}>{label}</Text>
    </Pressable>
  );
}

function PlayButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{ width: layout.minTouch, height: layout.minTouch, alignItems: 'center', justifyContent: 'center' }}
    >
      <Text style={[type.rowTitle, { color: colors.accent }]}>▶</Text>
    </Pressable>
  );
}

export function ReleaseDetailView({ release: r, onPlayVideo, otherListings, onBuyListing, onPlayAll, onBuyCheapest, onToggleWantlist, wanted, status = 'ready', onRetry, retrying }: Props) {
  const miniInset = useMiniPlayerInset();
  const { currency, rates } = useFx();
  const meta = [r.label, r.catno, r.year, r.country].filter(Boolean).join(' · ');
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: spacing.xxl * 2 + miniInset }}>
      <Gallery images={r.images} status={status} onRetry={onRetry} retrying={retrying} />

      <View style={{ paddingHorizontal: spacing.xl, paddingTop: spacing.lg, gap: spacing.xs }}>
        <Text accessibilityRole="header" style={[type.section, { color: colors.text }]}>
          {r.title}
        </Text>
        <Text style={[type.body, { color: colors.secondary }]}>{r.artist}</Text>
        {!!meta && <Text style={[type.secondary, { color: colors.tertiary }]}>{meta}</Text>}
        {r.formats.length > 0 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: spacing.sm }}>
            {r.formats.map((f) => (
              <Chip key={f} label={f} />
            ))}
          </View>
        )}
        {(onPlayAll || onBuyCheapest) && (
          <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md }}>
            {onPlayAll && <ActionButton testID="release-play-all" label="Play all" primary onPress={onPlayAll} />}
            {onBuyCheapest && <ActionButton testID="release-buy" label="Buy" accessibilityLabel="Buy the cheapest copy" onPress={onBuyCheapest} />}
          </View>
        )}
      </View>

      {status !== 'ready' && (
        <View style={{ marginTop: spacing.xl }}>
          <Text accessibilityRole="header" style={[type.section, { color: colors.text, paddingHorizontal: spacing.xl, marginBottom: spacing.sm }]}>
            Tracklist
          </Text>
          {status === 'error' && onRetry ? (
            <View style={{ paddingHorizontal: spacing.xl }}>
              <InlineError message="Couldn't load tracklist" onRetry={onRetry} busy={retrying} />
            </View>
          ) : (
            [150, 110, 170, 130].map((w) => (
              <View key={w} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, height: 52, paddingHorizontal: spacing.xl }}>
                <Skeleton width={24} height={14} />
                <Skeleton width={w} height={16} />
              </View>
            ))
          )}
        </View>
      )}

      {r.tracklist.length > 0 && (
        <View style={{ marginTop: spacing.xl }}>
          <Text accessibilityRole="header" style={[type.section, { color: colors.text, paddingHorizontal: spacing.xl, marginBottom: spacing.sm }]}>
            Tracklist
          </Text>
          {r.tracklist.map((t, i) => (
            <View
              key={`${t.position}-${i}`}
              accessible
              accessibilityLabel={`${t.position} ${t.title}${t.videoId ? '' : ', no video'}`}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing.md,
                minHeight: 52,
                paddingLeft: spacing.xl,
                paddingRight: spacing.sm,
                borderBottomWidth: 1,
                borderBottomColor: colors.hairline,
                opacity: t.videoId ? 1 : 0.45,
              }}
            >
              <Text style={[type.secondary, { color: colors.tertiary, width: 28 }]}>{t.position}</Text>
              <Text numberOfLines={1} style={[type.rowTitle, { color: colors.text, flex: 1 }]}>
                {t.title}
              </Text>
              <Text style={[type.caption, { color: colors.tertiary }]}>{t.duration}</Text>
              {t.videoId && onPlayVideo ? (
                <PlayButton label={`Play ${t.title}`} onPress={() => onPlayVideo(t.videoId!)} />
              ) : (
                <View style={{ width: layout.minTouch }} />
              )}
            </View>
          ))}
        </View>
      )}

      {r.otherVideos.length > 0 && onPlayVideo && (
        <View style={{ marginTop: spacing.xl }}>
          <Text accessibilityRole="header" style={[type.section, { color: colors.text, paddingHorizontal: spacing.xl, marginBottom: spacing.sm }]}>
            Videos
          </Text>
          {r.otherVideos.map((v) => (
            <View key={v.videoId} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingLeft: spacing.xl, paddingRight: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.hairline }}>
              <Text numberOfLines={1} style={[type.body, { color: colors.text, flex: 1 }]}>
                {v.title || 'Video'}
              </Text>
              <PlayButton label={`Play ${v.title || 'video'}`} onPress={() => onPlayVideo(v.videoId)} />
            </View>
          ))}
        </View>
      )}

      {otherListings && otherListings.length > 0 && (
        <View style={{ marginTop: spacing.xl }}>
          <Text accessibilityRole="header" style={[type.section, { color: colors.text, paddingHorizontal: spacing.xl, marginBottom: spacing.sm }]}>
            Copies at your sellers
          </Text>
          {otherListings.map((l) => (
            <View key={l.id} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 60, paddingLeft: spacing.xl, paddingRight: spacing.lg, gap: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.hairline }}>
              <View style={{ flex: 1 }}>
                <Text style={[type.rowTitle, { color: colors.text }]}>{l.seller}</Text>
                <Text style={[type.caption, { color: colors.secondary }]}>
                  {[formatConverted(l.price, l.currency, currency, rates), conditionText(l)].filter(Boolean).join(' · ')}
                </Text>
              </View>
              {onBuyListing && (
                <Pressable
                  testID={`release-buy-${l.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={`Buy from ${l.seller}`}
                  onPress={() => onBuyListing(l.id)}
                  style={{ minWidth: 56, minHeight: layout.minTouch, paddingHorizontal: 14, borderRadius: radii.chip, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}
                >
                  <Text style={[type.secondary, { color: colors.accent, fontWeight: '600' }]}>Buy</Text>
                </Pressable>
              )}
            </View>
          ))}
        </View>
      )}

      {onToggleWantlist && (
        <Pressable
          testID="release-wantlist"
          accessibilityRole="button"
          onPress={onToggleWantlist}
          style={{ marginTop: spacing.md, marginHorizontal: spacing.xl, minHeight: layout.minTouch, justifyContent: 'center' }}
        >
          <Text style={[type.rowTitle, { color: colors.accent }]}>{wanted ? 'Remove from wantlist' : 'Add to wantlist'}</Text>
        </Pressable>
      )}

      <Pressable
        testID="release-open-discogs"
        accessibilityRole="link"
        onPress={() => void Linking.openURL(r.discogsUrl)}
        style={{ marginTop: spacing.xl, marginHorizontal: spacing.xl, minHeight: 52, justifyContent: 'center' }}
      >
        <Text style={[type.rowTitle, { color: colors.accent }]}>Open on Discogs</Text>
      </Pressable>
    </ScrollView>
  );
}
