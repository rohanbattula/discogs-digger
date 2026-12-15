import { layout, spacing } from '../theme/tokens';
import { usePlayerState } from './contexts';

/**
 * Bottom space a scrolling screen must leave so its last rows can scroll
 * clear of the mini-player. Wave 3 contract: the player worker owns the
 * mini-player and refines when it is visible; screens add this to their
 * list's bottom padding.
 */
export function useMiniPlayerInset(): number {
  const visible = usePlayerState().current !== null;
  return visible ? layout.miniPlayerHeight + spacing.sm : 0;
}
