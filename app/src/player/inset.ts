import { useSegments } from 'expo-router';

import { layout, spacing } from '../theme/tokens';
import { useHasCurrent } from './contexts';

export type MiniPlayerPlace = 'hidden' | 'tabs' | 'stack';

const NO_MINI_PLAYER = new Set(['now-playing', 'queue', 'buy', 'sign-in', 'add-seller']);

/** Where the mini-player sits for the route's segments (it is mounted once, at the root). */
export function miniPlayerPlace(segments: readonly string[], hasQueue: boolean): MiniPlayerPlace {
  if (!hasQueue) return 'hidden';
  const first = segments[0] ?? '';
  if (NO_MINI_PLAYER.has(first)) return 'hidden';
  return first === '(tabs)' ? 'tabs' : 'stack';
}

export function useMiniPlayerPlace(): MiniPlayerPlace {
  const segments = useSegments();
  const hasQueue = useHasCurrent();
  return miniPlayerPlace(segments, hasQueue);
}

/**
 * Bottom space a scrolling screen must leave so its last rows can scroll
 * clear of the mini-player, on top of its own tab bar / home indicator space.
 */
export function useMiniPlayerInset(): number {
  return useMiniPlayerPlace() === 'hidden' ? 0 : layout.miniPlayerHeight + spacing.sm;
}
