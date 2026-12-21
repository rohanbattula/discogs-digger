import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useIsFocused, useNavigation, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, PanResponder, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useFx } from '../fx';
import { styleChips } from '../listings/format';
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

/** Four lines of text plus the style chip row, reserved so the layout doesn't jump between records. */
const TEXT_HEIGHT = 92 + 28;
const SIDE = spacing.xxl - spacing.xs;
const TOP_PAD = spacing.sm;
const BOTTOM_PAD = spacing.md;
/** Header, text block with its style row, scrub bar, transport and the two action rows. */
const FIXED_HEIGHT = 44 + TEXT_HEIGHT + 60 + 82 + (44 * 2 + spacing.sm);
const GAPS = 5;
const MIN_GAP = spacing.sm;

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
  const { width, height } = useWindowDimensions();
  const state = usePlayerState();
  const a = usePlayerActions();
  const triage = useTriage();
  const fx = useFx();
  const focused = useIsFocused();
  const { current, playing, loading, videoMode, skim } = state;
  const liked = useIsLiked(current?.listingId ?? null);
  const listing = useListing(current?.listingId ?? null);

  // Full content width, but never so tall that the other sections, at their
  // minimum gaps, no longer fit: a short phone gets a smaller square, not clipped controls.
  const art = Math.max(
    120,
    Math.min(
      width - SIDE * 2,
      height - insets.top - insets.bottom - TOP_PAD - BOTTOM_PAD - FIXED_HEIGHT - MIN_GAP * GAPS,
    ),
  );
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

  // Nothing left to show: back out (or go home when this was the first screen).
  useEffect(() => {
    if (current) return;
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [current, router]);

  // Drag down on the header to dismiss.
  const backRef = useRef(() => router.back());
  useEffect(() => {
    backRef.current = () => router.back();
  });
  // Handlers run on touch; they read refs only then.
  // eslint-disable-next-line react-hooks/refs
  const [pan] = useState(() =>
    PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => g.dy > 8 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderRelease: (_e, g) => {
        if (g.dy > 60) backRef.current();
      },
    }),
  );

  if (!current) return <View style={styles.root} />;

  const spinning = loading && playing;
  const source = state.source ?? current.seller;
  const styleNames = listing ? styleChips(listing, Infinity) : [];

  return (
    <View style={[styles.root, { paddingTop: insets.top + TOP_PAD, paddingBottom: insets.bottom + BOTTOM_PAD }]}>
      <ArtworkBackdrop thumb={current.thumb} />
      <View style={styles.grab} />
      <View style={styles.header} {...pan.panHandlers}>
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
            Playing from {source}
          </Text>
        </View>
        <View style={styles.icon} />
      </View>

      <View style={[styles.gap, { flex: 0.5 }]} />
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
              {!current.thumb ? (
                <View style={styles.artEmpty}>
                  <Ionicons name="disc-outline" size={72} color={colors.tertiary} />
                </View>
              ) : (
                <Image source={current.thumb} style={StyleSheet.absoluteFill} contentFit="cover" />
              )}
            </Pressable>
          )}
        </View>
      </View>

      <View style={styles.gap} />
      <View style={styles.text}>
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
        {styleNames.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.chipScroll}
            contentContainerStyle={styles.chips}
            testID="now-playing-styles"
          >
            {styleNames.map((s) => (
              <View key={s} style={styles.chip}>
                <Text numberOfLines={1} style={styles.chipText}>
                  {s}
                </Text>
              </View>
            ))}
          </ScrollView>
        ) : null}
      </View>

      <View style={[styles.gap, { flex: 0.5 }]} />
      <ScrubBar trackLabel={`${current.trackIndex + 1} of ${current.trackCount}`} enabled={focused} />

      <View style={[styles.gap, { flex: 0.5 }]} />
      <View style={styles.transport}>
        <Control icon="play-skip-back" label="Previous" onPress={a.previous} testID="now-playing-previous" />
        <View style={styles.column}>
          <Pressable
            onPress={a.toggle}
            testID="now-playing-toggle"
            accessibilityRole="button"
            accessibilityLabel={playing ? 'Pause' : 'Play'}
            style={styles.playSlot}
          >
            <View style={styles.playBtn}>
              {spinning ? (
                <ActivityIndicator color={colors.bg} />
              ) : (
                <Ionicons name={playing ? 'pause' : 'play'} size={30} color={colors.bg} />
              )}
            </View>
          </Pressable>
          <Text style={styles.controlLabel} numberOfLines={1} maxFontSizeMultiplier={1.2}>
            {playing ? 'Pause' : 'Play'}
          </Text>
        </View>
        <Control icon="play-forward" label="Next track" onPress={a.next} testID="now-playing-next-track" />
        <Control
          icon="play-skip-forward"
          label="Next record"
          onPress={a.nextRelease}
          accent
          testID="now-playing-next-record"
        />
      </View>

      <View style={styles.gap} />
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
      <View style={[styles.row, styles.rowSecond]}>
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
    <View style={[styles.column, accent ? { width: 82 } : null]}>
      <Pressable
        onPress={onPress}
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={styles.playSlot}
      >
        <Ionicons name={icon} size={30} color={accent ? colors.accent : colors.text} />
      </Pressable>
      <Text
        style={[styles.controlLabel, accent ? { color: colors.accent, fontWeight: '600' } : null]}
        numberOfLines={1}
        maxFontSizeMultiplier={1.2}
      >
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: SIDE },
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
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  artBox: { flex: 1, borderRadius: radii.gridArt, overflow: 'hidden' },
  artEmpty: { flex: 1, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' },
  text: { minHeight: TEXT_HEIGHT, justifyContent: 'flex-start' },
  gap: { flex: 1, minHeight: MIN_GAP },
  trackLine: { fontSize: 20, lineHeight: 26, fontWeight: '600', color: colors.text },
  artistLine: { ...type.body, color: colors.text, opacity: 0.8 },
  chipScroll: { flexGrow: 0, marginTop: spacing.sm },
  chips: { gap: 6, alignItems: 'center' },
  chip: { paddingHorizontal: 8, height: 20, borderRadius: radii.chip, backgroundColor: colors.raised, justifyContent: 'center' },
  chipText: { ...type.tabLabel, color: colors.secondary },
  meta: { ...type.caption, color: colors.secondary, marginTop: 2 },
  transport: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  column: { width: 70, alignItems: 'center' },
  // Every control's icon (or the play circle) is centred in the same 64pt square.
  playSlot: { width: 64, height: 64, alignItems: 'center', justifyContent: 'center' },
  controlLabel: { ...type.caption, color: colors.secondary },
  playBtn: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', gap: spacing.sm },
  rowSecond: { marginTop: spacing.sm },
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
