import { useEffect, useRef, useState } from 'react';
import { PanResponder, StyleSheet, Text, View } from 'react-native';

import { colors, spacing, type } from '../theme/tokens';
import { useCurrentKey, usePlayerActions } from './contexts';
import { formatTime } from './queue';
import { usePlaybackPosition } from './usePlaybackPosition';

/** The shown time stays at the seek target at most this long. */
const HOLD_MS = 2500;

/** Scrub bar; polls the player about twice a second while mounted. */
export function ScrubBar({ trackLabel, enabled = true }: { trackLabel?: string; enabled?: boolean }) {
  const { seek } = usePlayerActions();
  const { position, duration } = usePlaybackPosition(500, enabled);
  const key = useCurrentKey();
  const [width, setWidth] = useState(0);
  const [drag, setDrag] = useState<number | null>(null);
  /** Where the last seek went, shown until the player reports a time near it. */
  const [held, setHeld] = useState<{ key: string | null; to: number; at: number } | null>(null);
  const state = useRef({ width: 0, duration: 0 });
  useEffect(() => {
    state.current = { width, duration };
  }, [width, duration]);
  useEffect(() => {
    if (!held) return;
    const done = held.key !== key || Math.abs(position - held.to) < 1.5;
    const id = setTimeout(() => setHeld(null), done ? 0 : Math.max(0, HOLD_MS - (Date.now() - held.at)));
    return () => clearTimeout(id);
  }, [held, position, key]);

  const at = (x: number) => Math.min(1, Math.max(0, x / Math.max(1, state.current.width)));
  const keyRef = useRef(key);
  useEffect(() => {
    keyRef.current = key;
  });
  // Where the finger went down; moves are measured from it (locationX shifts mid-drag).
  const startX = useRef(0);
  // Handlers run on touch, not during render; they read refs only then.
  // eslint-disable-next-line react-hooks/refs
  const [pan] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        startX.current = e.nativeEvent.locationX;
        setDrag(at(startX.current));
      },
      onPanResponderMove: (_e, g) => setDrag(at(startX.current + g.dx)),
      onPanResponderRelease: (_e, g) => {
        const f = at(startX.current + g.dx);
        setDrag(null);
        const d = state.current.duration;
        if (d > 0) {
          setHeld({ key: keyRef.current, to: f * d, at: Date.now() });
          seek(f * d);
        }
      },
      onPanResponderTerminate: () => setDrag(null),
    }),
  );

  const shown = drag !== null ? drag * duration : held && held.key === key ? held.to : position;
  const frac = drag ?? (duration > 0 ? Math.min(1, shown / duration) : 0);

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
  hit: { height: 40, justifyContent: 'center' },
  track: { height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.22)', overflow: 'hidden' },
  fill: { height: 5, backgroundColor: colors.accent },
  times: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.xs },
  time: { ...type.caption, color: colors.secondary },
});
