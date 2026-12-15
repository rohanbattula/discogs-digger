import { useEffect, useRef, useState } from 'react';
import { PanResponder, StyleSheet, Text, View } from 'react-native';

import { colors, spacing, type } from '../theme/tokens';
import { usePlayerActions } from './contexts';
import { formatTime } from './queue';
import { usePlaybackPosition } from './usePlaybackPosition';

/** Scrub bar; polls the player about twice a second while mounted. */
export function ScrubBar({ trackLabel, enabled = true }: { trackLabel?: string; enabled?: boolean }) {
  const { seek } = usePlayerActions();
  const { position, duration } = usePlaybackPosition(500, enabled);
  const [width, setWidth] = useState(0);
  const [drag, setDrag] = useState<number | null>(null);
  const state = useRef({ width: 0, duration: 0 });
  useEffect(() => {
    state.current = { width, duration };
  }, [width, duration]);

  const at = (x: number) => Math.min(1, Math.max(0, x / Math.max(1, state.current.width)));
  // Handlers run on touch, not during render; they read refs only then.
  // eslint-disable-next-line react-hooks/refs
  const [pan] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => setDrag(at(e.nativeEvent.locationX)),
      onPanResponderMove: (e) => setDrag(at(e.nativeEvent.locationX)),
      onPanResponderRelease: (e) => {
        const f = at(e.nativeEvent.locationX);
        setDrag(null);
        if (state.current.duration > 0) seek(f * state.current.duration);
      },
      onPanResponderTerminate: () => setDrag(null),
    }),
  );

  const frac = drag ?? (duration > 0 ? Math.min(1, position / duration) : 0);
  const shown = drag !== null ? drag * duration : position;

  return (
    <View>
      <View
        {...pan.panHandlers}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        accessibilityRole="adjustable"
        accessibilityLabel="Seek within track"
        testID="scrub-bar"
        style={styles.hit}
      >
        <View style={styles.track} pointerEvents="none">
          <View style={[styles.fill, { width: `${frac * 100}%` }]} />
        </View>
      </View>
      <View style={styles.times}>
        <Text style={styles.time}>{formatTime(shown)}</Text>
        {trackLabel ? <Text style={styles.time}>{trackLabel}</Text> : null}
        <Text style={styles.time}>-{formatTime(Math.max(0, duration - shown))}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hit: { height: 28, justifyContent: 'center' },
  track: { height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.22)', overflow: 'hidden' },
  fill: { height: 5, backgroundColor: colors.accent },
  times: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.xs },
  time: { ...type.caption, color: colors.secondary },
});
