import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useNavigation, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useFx } from '../fx';
import { useIsFocused } from 'expo-router';
import { ArtworkBackdrop } from '../player/ArtworkBackdrop';
import { usePlayerActions, usePlayerState, useTriage } from '../player/contexts';
import { releaseLine, sellerLine } from '../player/format';
import { ScrubBar } from '../player/ScrubBar';
import { colors, radii, spacing, type } from '../theme/tokens';
import { useIsLiked, useListing } from '../wiring';

interface NavEvents {
  addListener(
    type: 'transitionStart' | 'transitionEnd' | 'blur' | 'focus',
    cb: (e: { data: { closing: boolean } }) => void,
  ): () => void;
}

type IconName = React.ComponentProps<typeof Ionicons>['name'];

function Pill({
  label,
  icon,
  on,
  onPress,
  flex = 1,
  round,
  testID,
}: {
  label: string;
  icon?: IconName;
  on?: boolean;
  onPress: () => void;
  flex?: number;
  round?: boolean;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityRole="button"
      accessibilityState={on === undefined ? undefined : { selected: on }}
      style={[styles.pill, round ? styles.pillRound : null, { flex }, on ? styles.pillOn : null]}
    >
      {icon ? <Ionicons name={icon} size={18} color={on ? colors.onAccent : colors.text} /> : null}
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={1.2}
        style={[styles.pillText, round ? { fontSize: 14 } : null, on ? { color: colors.onAccent } : null]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export default function NowPlaying() {
  const router = useRouter();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const state = usePlayerState();
  const a = usePlayerActions();
  const triage = useTriage();
  const fx = useFx();
  const focused = useIsFocused();
  const { current, playing, loading, videoMode, skim } = state;
  const liked = useIsLiked(current?.listingId ?? null);
  const listing = useListing(current?.listingId ?? null);

  const art = Math.min(width - spacing.xxl * 2 + spacing.lg, 342);
  const artRef = useRef<React.ComponentRef<typeof View>>(null);
  const setFrame = a.setVideoFrame;

  const measure = useCallback(() => {
    artRef.current?.measureInWindow((x: number, y: number, w: number, h: number) => {
      if (w > 0 && h > 0) setFrame({ x, y, width: w, height: h });
    });
  }, [setFrame]);

  // The live video sits over the artwork square, but only once the screen has
  // settled, not while it is leaving, and not while Queue (or anything) covers it.
  useEffect(() => {
    // Native-stack events; the generic navigation type doesn't list them.
    const nav = navigation as unknown as NavEvents;
    let regain: ReturnType<typeof setTimeout> | undefined;
    const done = nav.addListener('transitionEnd', (e) => {
      if (e.data.closing) setFrame(null);
      else measure();
    });
    const start = nav.addListener('transitionStart', (e) => {
      if (e.data.closing) setFrame(null);
    });
    const blur = nav.addListener('blur', () => {
      clearTimeout(regain);
      setFrame(null);
    });
    const focus = nav.addListener('focus', () => {
      regain = setTimeout(measure, 400);
    });
    const fallback = setTimeout(measure, 500);
    return () => {
      done();
      start();
      blur();
      focus();
      clearTimeout(fallback);
      clearTimeout(regain);
      setFrame(null);
    };
  }, [navigation, measure, setFrame]);

  // Nothing left to show: back out.
  useEffect(() => {
    if (!current && router.canGoBack()) router.back();
  }, [current, router]);

  if (!current) return <View style={styles.root} />;

  const placeholder = loading && !videoMode;
  const source = state.source && state.source !== current.seller ? state.source : null;

  return (
    <View style={[styles.root, { paddingTop: insets.top + spacing.sm, paddingBottom: insets.bottom + spacing.md }]}>
      <ArtworkBackdrop thumb={current.thumb} />
      <View style={styles.grab} />
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          style={styles.icon}
          testID="now-playing-close"
          accessibilityRole="button"
          accessibilityLabel="Close Now Playing"
        >
          <Ionicons name="chevron-down" size={28} color={colors.text} />
        </Pressable>
        <View style={styles.headerText}>
          <Text style={styles.from} numberOfLines={1} maxFontSizeMultiplier={1.3}>
            Playing from {current.seller}
          </Text>
          {source ? (
            <Text style={styles.fromName} numberOfLines={1} maxFontSizeMultiplier={1.3}>
              {source}
            </Text>
          ) : null}
        </View>
        <View style={styles.icon} />
      </View>

      <View style={{ alignItems: 'center' }}>
        <View ref={artRef} onLayout={measure} style={{ width: art, height: art }}>
          {videoMode ? (
            <View style={[styles.artBox, { backgroundColor: '#000' }]} />
          ) : (
            <Pressable
              onPress={() => a.setVideoMode(true)}
              testID="now-playing-artwork"
              accessibilityRole="button"
              accessibilityLabel="Show YouTube video"
              style={styles.artBox}
            >
              {placeholder || !current.thumb ? (
                <View style={styles.artEmpty}>
                  {!placeholder ? <Ionicons name="disc-outline" size={72} color={colors.tertiary} /> : null}
                </View>
              ) : (
                <Image source={current.thumb} style={StyleSheet.absoluteFill} contentFit="cover" />
              )}
            </Pressable>
          )}
        </View>
      </View>

      <View style={styles.text}>
        {placeholder ? (
          <>
            <View style={[styles.ph, { width: 220, height: 22 }]} />
            <View style={[styles.ph, { width: 260, height: 16, marginTop: 8 }]} />
            <View style={[styles.ph, { width: 200, height: 13, marginTop: 8 }]} />
          </>
        ) : (
          <>
            <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={styles.trackLine}>
              {current.video.title}
            </Text>
            <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={styles.artistLine}>
              {current.artist} — {current.title}
            </Text>
            <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={styles.meta}>
              {releaseLine(listing)}
            </Text>
            <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={styles.meta}>
              {sellerLine(current, fx.currency, fx.rates)}
            </Text>
          </>
        )}
      </View>

      <ScrubBar trackLabel={`${current.trackIndex + 1} of ${current.trackCount}`} enabled={focused} />

      <View style={styles.transport}>
        <Control icon="play-skip-back" label="Previous" onPress={a.previous} testID="now-playing-previous" />
        <Pressable
          onPress={a.toggle}
          testID="now-playing-toggle"
          accessibilityRole="button"
          accessibilityLabel={loading ? 'Loading' : playing ? 'Pause' : 'Play'}
          style={styles.playBtn}
        >
          {loading ? (
            <ActivityIndicator color={colors.bg} />
          ) : (
            <Ionicons name={playing ? 'pause' : 'play'} size={30} color={colors.bg} />
          )}
        </Pressable>
        <Control icon="play-forward" label="Next track" onPress={a.next} testID="now-playing-next-track" />
        <Control
          icon="play-skip-forward"
          label="Next record"
          onPress={a.nextRelease}
          accent
          testID="now-playing-next-record"
        />
      </View>

      <View style={styles.row}>
        <Pill label="Pass" icon="close" testID="now-playing-pass" onPress={() => triage.pass(current.releaseId)} />
        <Pill
          label={liked ? 'Liked' : 'Like'}
          icon={liked ? 'heart' : 'heart-outline'}
          on={liked}
          testID="now-playing-like"
          onPress={() => triage.like(current.listingId)}
        />
        <Pill label="Buy" icon="cart-outline" testID="now-playing-buy" onPress={() => triage.buy(current.listingId)} />
      </View>
      <View style={styles.row}>
        <Pill
          flex={1.5}
          round
          label={`Skim ${state.skimStartPercent}% · ${state.skimAdvanceSeconds}s`}
          on={skim}
          testID="now-playing-skim"
          onPress={() => a.setSkim(!skim)}
        />
        <Pill round label="Queue" icon="list" testID="now-playing-queue" onPress={() => router.push('/queue')} />
        <Pill
          round
          label="Release"
          icon="information-circle-outline"
          testID="now-playing-release"
          onPress={() => router.push({ pathname: '/release/[id]', params: { id: String(current.releaseId) } })}
        />
      </View>
    </View>
  );
}

function Control({
  icon,
  label,
  onPress,
  accent,
  testID,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  accent?: boolean;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={styles.control}
    >
      <Ionicons name={icon} size={30} color={accent ? colors.accent : colors.text} />
      <Text
        style={[styles.controlLabel, accent ? { color: colors.accent, fontWeight: '600' } : null]}
        numberOfLines={1}
        maxFontSizeMultiplier={1.2}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: spacing.xxl - spacing.xs },
  grab: {
    position: 'absolute',
    top: 10,
    alignSelf: 'center',
    width: 36,
    height: 5,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.35)',
  },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  headerText: { flex: 1, alignItems: 'center' },
  from: { ...type.caption, color: colors.secondary },
  fromName: { ...type.caption, fontWeight: '600', color: colors.text },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  artBox: { flex: 1, borderRadius: radii.gridArt, overflow: 'hidden' },
  artEmpty: { flex: 1, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' },
  text: { minHeight: 92, marginTop: spacing.md, justifyContent: 'flex-start' },
  trackLine: { fontSize: 20, lineHeight: 26, fontWeight: '600', color: colors.text },
  artistLine: { ...type.body, color: colors.text, opacity: 0.8 },
  meta: { ...type.caption, color: colors.secondary, marginTop: 2 },
  ph: { borderRadius: 4, backgroundColor: colors.raised },
  transport: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginTop: spacing.sm },
  control: { width: 76, alignItems: 'center', minHeight: 64 },
  controlLabel: { ...type.caption, color: colors.secondary, marginTop: 2 },
  playBtn: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  pill: {
    minHeight: 44,
    minWidth: 0,
    borderRadius: radii.button,
    backgroundColor: 'rgba(255,255,255,0.12)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: spacing.sm,
  },
  pillRound: { borderRadius: radii.chip },
  pillOn: { backgroundColor: colors.accent },
  pillText: { fontSize: 15, fontWeight: '600', color: colors.text },
});
