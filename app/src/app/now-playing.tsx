import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useNavigation, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { usePlayerActions, usePlayerState, useTriage } from '../player/contexts';
import { listingLine } from '../player/format';
import { ScrubBar } from '../player/ScrubBar';
import { colors, radii, spacing, type } from '../theme/tokens';

/** No color extraction library is installed: one fixed dark tint. */
const TINT = '#16161B';

interface TransitionNav {
  addListener(type: 'transitionStart' | 'transitionEnd', cb: (e: { data: { closing: boolean } }) => void): () => void;
}

type IconName = React.ComponentProps<typeof Ionicons>['name'];

function Pill({
  label,
  icon,
  on,
  onPress,
  flex = 1,
}: {
  label: string;
  icon?: IconName;
  on?: boolean;
  onPress: () => void;
  flex?: number;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={on === undefined ? undefined : { selected: on }}
      style={[styles.pill, { flex }, on ? styles.pillOn : null]}
    >
      {icon ? <Ionicons name={icon} size={18} color={on ? colors.onAccent : colors.text} /> : null}
      <Text numberOfLines={1} style={[styles.pillText, on ? { color: colors.onAccent } : null]}>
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
  const [, bump] = useState(0);
  const { current, playing, loading, videoMode, shuffle, skim } = state;

  const art = Math.min(width - spacing.xxl * 2 + spacing.lg, 342);
  const artRef = useRef<React.ComponentRef<typeof View>>(null);
  const setFrame = a.setVideoFrame;

  const measure = useCallback(() => {
    artRef.current?.measureInWindow((x: number, y: number, w: number, h: number) => {
      if (w > 0 && h > 0) setFrame({ x, y, width: w, height: h });
    });
  }, [setFrame]);

  // The live video sits over the artwork square, but only once the screen has
  // settled, and not while it is leaving.
  useEffect(() => {
    // Native-stack transition events; the generic navigation type doesn't list them.
    const nav = navigation as unknown as TransitionNav;
    const done = nav.addListener('transitionEnd', (e) => {
      if (e.data.closing) setFrame(null);
      else measure();
    });
    const start = nav.addListener('transitionStart', (e) => {
      if (e.data.closing) setFrame(null);
    });
    const fallback = setTimeout(measure, 500);
    return () => {
      done();
      start();
      clearTimeout(fallback);
      setFrame(null);
    };
  }, [navigation, measure, setFrame]);

  // Nothing left to show: back out.
  useEffect(() => {
    if (!current && router.canGoBack()) router.back();
  }, [current, router]);

  if (!current) return <View style={styles.root} />;

  const liked = triage.isLiked(current.listingId);
  const placeholder = loading && !videoMode;

  return (
    <View style={[styles.root, { paddingTop: insets.top + spacing.sm, paddingBottom: insets.bottom + spacing.md }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.icon} accessibilityRole="button" accessibilityLabel="Close Now Playing">
          <Ionicons name="chevron-down" size={28} color={colors.text} />
        </Pressable>
        <View style={styles.headerText}>
          <Text style={styles.from} numberOfLines={1}>
            Playing from
          </Text>
          <Text style={styles.fromName} numberOfLines={1}>
            {current.seller}
          </Text>
        </View>
        <Pressable
          onPress={() => a.setVideoMode(!videoMode)}
          style={styles.icon}
          accessibilityRole="button"
          accessibilityLabel={videoMode ? 'Show artwork' : 'Show YouTube video'}
        >
          <Ionicons name={videoMode ? 'image-outline' : 'logo-youtube'} size={24} color={colors.text} />
        </Pressable>
      </View>

      <View style={{ alignItems: 'center' }}>
        <View ref={artRef} onLayout={measure} style={{ width: art, height: art }}>
          {videoMode ? (
            <View style={[styles.artBox, { backgroundColor: '#000' }]} />
          ) : (
            <Pressable
              onPress={() => a.setVideoMode(true)}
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
            <Text numberOfLines={1} style={styles.trackLine}>
              {current.video.title}
            </Text>
            <Text numberOfLines={1} style={styles.artistLine}>
              {current.artist} — {current.title}
            </Text>
            <Text numberOfLines={1} style={styles.meta}>
              {listingLine(current)}
            </Text>
          </>
        )}
      </View>

      <ScrubBar trackLabel={`${current.trackIndex + 1} of ${current.trackCount}`} />

      <View style={styles.transport}>
        <Control icon="play-skip-back" label="Previous" onPress={a.previous} />
        <Pressable
          onPress={a.toggle}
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
        <Control icon="play-forward" label="Next track" onPress={a.next} />
        <Control icon="play-skip-forward" label="Next release" onPress={a.nextRelease} accent />
      </View>

      <View style={styles.row}>
        <Pill
          label="Pass"
          icon="close"
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            triage.pass(current.releaseId);
            a.nextRelease();
          }}
        />
        <Pill
          label={liked ? 'Liked' : 'Like'}
          icon={liked ? 'heart' : 'heart-outline'}
          on={liked}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
            if (!liked) triage.like(current.listingId);
            bump((n) => n + 1);
          }}
        />
        <Pill label="Buy" icon="cart-outline" onPress={() => triage.buy(current.listingId)} />
      </View>
      <View style={styles.row}>
        <Pill
          flex={1.6}
          label={`Skim ${state.skimStartPercent}% · ${state.skimAdvanceSeconds}s`}
          on={skim}
          onPress={() => a.setSkim(!skim)}
        />
        <Pill label="Shuffle" icon="shuffle" on={shuffle} onPress={() => a.setShuffle(!shuffle)} />
        <Pill label="Queue" icon="list" onPress={() => router.push('/queue')} />
      </View>
    </View>
  );
}

function Control({ icon, label, onPress, accent }: { icon: IconName; label: string; onPress: () => void; accent?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={styles.control}>
      <Ionicons name={icon} size={30} color={accent ? colors.accent : colors.text} />
      <Text style={[styles.controlLabel, accent ? { color: colors.accent, fontWeight: '600' } : null]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: TINT, paddingHorizontal: spacing.xxl - spacing.xs },
  header: { flexDirection: 'row', alignItems: 'center', height: 44 },
  headerText: { flex: 1, alignItems: 'center' },
  from: { ...type.caption, color: colors.secondary },
  fromName: { ...type.caption, fontWeight: '600', color: colors.text },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  artBox: { flex: 1, borderRadius: radii.gridArt, overflow: 'hidden' },
  artEmpty: { flex: 1, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' },
  text: { height: 92, marginTop: spacing.md, justifyContent: 'flex-start' },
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
    height: 44,
    minWidth: 0,
    borderRadius: radii.button,
    backgroundColor: 'rgba(255,255,255,0.12)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: spacing.sm,
  },
  pillOn: { backgroundColor: colors.accent },
  pillText: { fontSize: 15, fontWeight: '600', color: colors.text },
});

