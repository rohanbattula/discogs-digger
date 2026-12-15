import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { useCurrentKey, usePlayerActions, usePlayerState } from './contexts';

interface Time {
  key: string | null;
  position: number;
  duration: number;
}

/** A read the web player doesn't answer within this long counts as no answer. */
const READ_TIMEOUT_MS = 800;

function withTimeout<T>(p: Promise<T>, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const id = setTimeout(() => resolve(fallback), READ_TIMEOUT_MS);
    p.then(
      (v) => {
        clearTimeout(id);
        resolve(v);
      },
      () => {
        clearTimeout(id);
        resolve(fallback);
      },
    );
  });
}

/**
 * Polls the player for time. Position isn't shared state (NFR-4): only the
 * component that shows it re-renders, and only while `enabled` (pass false
 * while it is covered) and the app is in front. The duration is read again
 * for every track.
 *
 * The position and the duration are read side by side, so a slow or missing
 * duration never holds the position back. When the web player doesn't answer
 * while audio is playing, the last time it gave advances with the clock
 * instead of sitting at 0:00.
 */
export function usePlaybackPosition(intervalMs: number, enabled = true) {
  const { getPosition, getDuration } = usePlayerActions();
  const { playing, loading } = usePlayerState();
  const running = playing && !loading;
  const key = useCurrentKey();
  const [time, setTime] = useState<Time>({ key: null, position: 0, duration: 0 });

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    let duration = 0;
    // The last position the player reported, and when.
    let known = { at: Date.now(), position: 0 };
    let answered = false;
    const tick = async () => {
      if (AppState.currentState !== 'active') return;
      const [reported, length] = await Promise.all([
        withTimeout<number | null>(getPosition(), null),
        duration > 0 ? Promise.resolve(duration) : withTimeout(getDuration(), 0),
      ]);
      if (!alive) return;
      const now = Date.now();
      let position = known.position;
      // getPosition falls back to its last value; a repeat of 0 while playing is no news.
      if (reported !== null && (reported > 0 || !running || answered)) {
        position = reported;
        answered = answered || reported > 0;
        known = { at: now, position };
      } else if (running) {
        position = known.position + (now - known.at) / 1000;
      } else {
        known = { at: now, position };
      }
      if (length > 0) duration = length;
      const shown = duration > 0 ? Math.min(position, duration) : position;
      setTime((t) =>
        t.key === key && Math.abs(t.position - shown) < 0.01 && t.duration === duration
          ? t
          : { key, position: shown, duration },
      );
    };
    void tick();
    const id = setInterval(tick, intervalMs);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [enabled, intervalMs, getPosition, getDuration, key, running]);

  // A time read for another track is never shown for this one.
  return time.key === key ? time : { key, position: 0, duration: 0 };
}
