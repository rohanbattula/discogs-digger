import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { useCurrentKey, usePlayerActions } from './contexts';

interface Time {
  key: string | null;
  position: number;
  duration: number;
}

/**
 * Polls the player for time. Position isn't shared state (NFR-4): only the
 * component that shows it re-renders, and only while `enabled` (pass false
 * while it is covered) and the app is in front. The duration is read again
 * for every track.
 */
export function usePlaybackPosition(intervalMs: number, enabled = true) {
  const { getPosition, getDuration } = usePlayerActions();
  const key = useCurrentKey();
  const [time, setTime] = useState<Time>({ key: null, position: 0, duration: 0 });

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    let duration = 0;
    const tick = async () => {
      if (AppState.currentState !== 'active') return;
      const position = await getPosition();
      if (!(duration > 0)) duration = await getDuration();
      if (alive) {
        setTime((t) => (t.key === key && t.position === position && t.duration === duration ? t : { key, position, duration }));
      }
    };
    void tick();
    const id = setInterval(tick, intervalMs);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [enabled, intervalMs, getPosition, getDuration, key]);

  // A time read for another track is never shown for this one.
  return time.key === key ? time : { key, position: 0, duration: 0 };
}
