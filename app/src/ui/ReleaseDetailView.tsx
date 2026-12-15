import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useState } from 'react';
import { FlatList, Linking, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';

import { colors, layout, radii, spacing, type } from '../theme/tokens';
import { formatConverted, formatPrice } from '../fx/rates';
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
  /** Heart in the action row: in the Crate or not. Hidden while onToggleLike is absent. */
  liked?: boolean;
  onToggleLike?: () => void;
  /**
   * 'loading' and 'error' mean `release` holds only what was already known
   * (header, a thumbnail). The artwork and tracklist show a placeholder or
   * an inline error with Retry for what is missing (FR-8.8).
   */
  status?: 'ready' | 'loading' | 'error';
  onRetry?: () => void;
  retrying?: boolean;
}

/** The seller's own price first, the converted one second (same as seller rows). */
function copyPrices(l: Listing, currency: string, rates: Parameters<typeof formatConverted>[3]): string[] {
  const own = formatPrice(l.price, l.currency);
  if (l.currency.toUpperCase() === currency.toUpperCase()) return [own];
  const converted = formatConverted(l.price, l.currency, currency, rates);
  return converted === own ? [own] : [own, converted];
}

function Chip({ label }: { label: string }) {
  return (
    <Text style={[type.caption, { color: colors.text, backgroundColor: colors.raised, paddingHorizontal: 10, lineHeight: 24, borderRadius: radii.chip, overflow: 'hidden' }]}>
      {label}
    </Text>
  );
}

/** The title sits on a dark band across the bottom of the artwork. */
function TitleOverlay({ title }: { title: string }) {
  if (!title) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, backgroundColor: 'rgba(0,0,0,0.6)' }}>
      <Text accessibilityRole="header" numberOfLines={2} style={[type.section, { color: colors.text }]}>
        {title}
      </Text>
    </View>
  );
}

function Gallery({ images, title, status, onRetry, retrying }: { images: string[]; title: string; status: 'ready' | 'loading' | 'error'; onRetry?: () => void; retrying?: boolean }) {
  const { width } = useWindowDimensions();
  const [page, setPage] = useState(0);
  const side = (width - ART) / 2;
  if (images.length === 0) {
    return (
      <View style={{ marginTop: spacing.sm, alignSelf: 'center', width: ART, height: ART, borderRadius: radii.gridArt, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        {status === 'error' && onRetry ? <InlineError message="Couldn't load artwork" onRetry={onRetry} busy={retrying} /> : null}
        <TitleOverlay title={title} />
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
          <View style={{ width: ART, height: ART, borderRadius: radii.gridArt, overflow: 'hidden', backgroundColor: colors.raised }}>
            <Image
              source={{ uri: item }}
              accessibilityLabel={`Artwork ${index + 1} of ${images.length}`}
              contentFit="cover"
              transition={150}
              style={{ width: ART, height: ART }}
            />
            <TitleOverlay title={title} />
          </View>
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

export function ReleaseDetailView({ release: r, onPlayVideo, otherListings, onBuyListing, onPlayAll, onBuyCheapest, onToggleWantlist, wanted, liked, onToggleLike, status = 'ready', onRetry, retrying }: Props) {
  const miniInset = useMiniPlayerInset();
  const { currency, rates } = useFx();
  const meta = [r.label, r.catno, r.year, r.country].filter(Boolean).join(' · ');
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: spacing.xxl * 2 + miniInset }}>
      <Gallery images={r.images} title={r.title} status={status} onRetry={onRetry} retrying={retrying} />

      <View style={{ paddingHorizontal: spacing.xl, paddingTop: spacing.lg, gap: spacing.xs }}>
        <Text style={[type.body, { color: colors.text }]}>{r.artist}</Text>
        {!!meta && <Text style={[type.secondary, { color: colors.tertiary }]}>{meta}</Text>}
        {r.formats.length > 0 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: spacing.sm }}>
            {r.formats.map((f) => (
              <Chip key={f} label={f} />
            ))}
          </View>
        )}
        {(onPlayAll || onBuyCheapest || onToggleLike) && (
          <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md }}>
            {onPlayAll && <ActionButton testID="release-play-all" label="Play all" primary onPress={onPlayAll} />}
            {onToggleLike && (
              <Pressable
                testID="release-like"
                accessibilityRole="button"
                accessibilityLabel={liked ? 'Remove from Crate' : 'Add to Crate'}
                accessibilityState={{ selected: !!liked }}
                onPress={onToggleLike}
                style={{ width: layout.minTouch, minHeight: layout.minTouch, borderRadius: radii.button, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.raised }}
              >
                <Ionicons name={liked ? 'heart' : 'heart-outline'} size={22} color={liked ? colors.accent : colors.text} />
              </Pressable>
            )}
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
          {r.tracklist.map((t, i) => {
            const playable = !!t.videoId && !!onPlayVideo;
            return (
              <Pressable
                key={`${t.position}-${i}`}
                accessibilityRole={playable ? 'button' : undefined}
                accessibilityLabel={`${t.position} ${t.title}${t.videoId ? '' : ', no video'}`}
                disabled={!playable}
                onPress={playable ? () => onPlayVideo(t.videoId!) : undefined}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: spacing.md,
                  minHeight: 52,
                  paddingLeft: spacing.xl,
                  paddingRight: spacing.sm,
                  borderBottomWidth: 1,
                  borderBottomColor: colors.hairline,
                }}
              >
                <Text style={[type.secondary, { color: colors.tertiary, width: 28, opacity: t.videoId ? 1 : 0.45 }]}>{t.position}</Text>
                <Text numberOfLines={1} style={[type.rowTitle, { color: colors.text, flex: 1, opacity: t.videoId ? 1 : 0.45 }]}>
                  {t.title}
                </Text>
                <Text style={[type.caption, { color: colors.tertiary }]}>{t.duration}</Text>
                {t.videoId ? (
                  onPlayVideo ? (
                    <View style={{ width: layout.minTouch, height: layout.minTouch, alignItems: 'center', justifyContent: 'center' }}>
                      <Text style={[type.rowTitle, { color: colors.accent }]}>▶</Text>
                    </View>
                  ) : (
                    <View style={{ width: layout.minTouch }} />
                  )
                ) : (
                  <Text style={[type.caption, { color: colors.tertiary, minWidth: 64, textAlign: 'right', paddingRight: spacing.sm }]}>No video</Text>
                )}
              </Pressable>
            );
          })}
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
                  {[...copyPrices(l, currency, rates), conditionText(l)].filter(Boolean).join(' · ')}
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
