import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { GestureDetector, useExclusiveGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';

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
  const commit = (f: number) => {
    setDrag(null);
    const d = state.current.duration;
    if (d > 0) {
      setHeld({ key: keyRef.current, to: f * d, at: Date.now() });
      seek(f * d);
    }
  };
  // Native gestures, not a PanResponder: Now Playing's swipe-down (the native
  // stack's full-screen pan) starts after ~10 pt in any direction and cancels
  // JS touches, so a responder lost every drag. This pan claims the touch
  // after 1 pt, which makes the screen's pan fail instead. The thumb follows
  // the finger and the seek happens on release; a tap seeks straight away.
  const scrub = usePanGesture({
    runOnJS: true,
    minDistance: 1,
    onActivate: (e) => setDrag(at(e.x)),
    onUpdate: (e) => setDrag(at(e.x)),
    onFinalize: (e) => {
      if (e.canceled) setDrag(null);
      else commit(at(e.x));
    },
  });
  const tap = useTapGesture({
    runOnJS: true,
    onActivate: (e) => commit(at(e.x)),
  });
  const gesture = useExclusiveGestures(scrub, tap);

  const shown = drag !== null ? drag * duration : held && held.key === key ? held.to : position;
  const frac = drag ?? (duration > 0 ? Math.min(1, shown / duration) : 0);

  return (
    <View>
      <GestureDetector gesture={gesture}>
        <View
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
      </GestureDetector>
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
