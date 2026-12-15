import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';

import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { usePlayerActions, usePlayerState } from '../player/contexts';
import { useMiniPlayerPlace } from '../player/inset';
import { usePlaybackPosition } from '../player/usePlaybackPosition';
import { colors, layout, radii, spacing, type } from '../theme/tokens';

/** Fraction of the track played, as a thin line along the bottom edge. */
function Progress() {
  const { position, duration } = usePlaybackPosition(1000);
  const pct = duration > 0 ? Math.min(1, position / duration) : 0;
  return (
    <View style={styles.rail} pointerEvents="none">
      <View style={[styles.progress, { width: `${pct * 100}%` }]} />
    </View>
  );
}

/**
 * The mini-player (FR-5.5), mounted once at the root: above the tab bar on
 * tab screens, above the home indicator elsewhere, and absent on Now
 * Playing, Queue, Buy, sign-in and Add seller. Tap or swipe up opens Now
 * Playing.
 */
export function MiniPlayerSlot() {
  const { current, playing, loading } = usePlayerState();
  const place = useMiniPlayerPlace();
  const insets = useSafeAreaInsets();
  const { toggle, nextRelease } = usePlayerActions();
  const router = useRouter();
  const open = () => router.push('/now-playing');
  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  });

  // Handlers run on touch, not during render; they read refs only then.
  // eslint-disable-next-line react-hooks/refs
  const [pan] = useState(() =>
    PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => g.dy < -8 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderRelease: (_e, g) => {
        if (g.dy < -30) openRef.current();
      },
    }),
  );

  if (!current || place === 'hidden') return null;
  const bottom = place === 'tabs' ? layout.tabBarHeight + spacing.sm : Math.max(insets.bottom, spacing.sm);

  return (
    <View style={[styles.wrap, { bottom }]} pointerEvents="box-none" testID="mini-player">
      <View style={styles.bar}>
        <BlurView intensity={40} tint="dark" style={StyleSheet.absoluteFill} />
        <View style={[StyleSheet.absoluteFill, styles.tint]} />
        <View style={styles.info} {...pan.panHandlers}>
          <Pressable
            style={styles.infoPress}
            onPress={open}
            accessibilityRole="button"
            accessibilityLabel="Open Now Playing"
            testID="mini-player-open"
          >
            <View style={styles.art}>
              {!current.thumb ? null : <Image source={current.thumb} style={StyleSheet.absoluteFill} />}
            </View>
            <View style={styles.text}>
              <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={styles.track}>
                {current.title}
              </Text>
              <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={styles.sub}>
                {current.artist} · Track {current.trackIndex + 1} of {current.trackCount}
              </Text>
            </View>
          </Pressable>
        </View>
        <Pressable
          style={styles.btn}
          onPress={toggle}
          accessibilityRole="button"
          accessibilityLabel={playing ? 'Pause' : 'Play'}
          testID="mini-player-toggle"
        >
          {loading && playing ? (
            <ActivityIndicator color={colors.text} />
          ) : (
            <Ionicons name={playing ? 'pause' : 'play'} size={26} color={colors.text} />
          )}
        </Pressable>
        <Pressable
          style={styles.btn}
          onPress={nextRelease}
          accessibilityRole="button"
          accessibilityLabel="Next record"
          testID="mini-player-next-record"
        >
          <Ionicons name="play-skip-forward" size={24} color={colors.text} />
        </Pressable>
        <Progress />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: spacing.sm,
    right: spacing.sm,
    height: layout.miniPlayerHeight,
  },
  bar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radii.card,
    overflow: 'hidden',
    paddingRight: spacing.xs,
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 6 },
  },
  tint: { backgroundColor: 'rgba(44,44,48,0.72)' },
  info: { flex: 1, minWidth: 0, height: '100%' },
  infoPress: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: spacing.sm,
  },
  art: {
    width: 44,
    height: 44,
    borderRadius: radii.listArt,
    backgroundColor: colors.raised,
    overflow: 'hidden',
  },
  text: { flex: 1, minWidth: 0 },
  track: { ...type.rowTitle, fontSize: 15, color: colors.text },
  sub: { ...type.caption, color: colors.secondary },
  btn: {
    width: layout.minTouch,
    height: layout.minTouch,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rail: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 3,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  progress: { height: 3, backgroundColor: colors.accent },
});
