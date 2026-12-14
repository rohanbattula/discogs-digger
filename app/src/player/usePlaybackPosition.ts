import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { usePlayerActions } from './contexts';

/**
 * Polls the player for time. Position isn't shared state (NFR-4): only the
 * component that shows it re-renders, and only while it is mounted and the
 * app is in front.
 */
export function usePlaybackPosition(intervalMs: number, enabled = true) {
  const { getPosition, getDuration } = usePlayerActions();
  const [time, setTime] = useState({ position: 0, duration: 0 });

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    let duration = 0;
    const tick = async () => {
      if (AppState.currentState !== 'active') return;
      const position = await getPosition();
      if (!(duration > 0)) duration = await getDuration();
      if (alive) setTime((t) => (t.position === position && t.duration === duration ? t : { position, duration }));
    };
    void tick();
    const id = setInterval(tick, intervalMs);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [enabled, intervalMs, getPosition, getDuration]);

  return time;
}
