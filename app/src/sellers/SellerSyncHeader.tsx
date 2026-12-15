import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import type { Seller, SyncProgress } from '../model/types';
import { colors, layout, radii, spacing, type } from '../theme/tokens';
import { formatCount, sellerStats, syncLabel } from './format';
import { isStale } from '../sync/engine';

interface Props {
  seller: Seller;
  progress: SyncProgress;
  onCancel(): void;
  onResume(): void;
  onFullRefresh(): void;
  onRetry(): void;
}

function Action({ label, onPress, primary, testID }: { label: string; onPress(): void; primary?: boolean; testID: string }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={{
        minHeight: layout.minTouch,
        paddingHorizontal: spacing.lg,
        borderRadius: radii.button,
        justifyContent: 'center',
        backgroundColor: primary ? colors.accent : colors.raised,
      }}
    >
      <Text style={[type.rowTitle, { color: primary ? colors.onAccent : colors.text }]}>{label}</Text>
    </Pressable>
  );
}

/** Sync progress and controls, as in SellerSyncing.dc.html (FR-3.4). */
export function SellerSyncHeader({ seller, progress, onCancel, onResume, onFullRefresh, onRetry }: Props) {
  const [now] = useState(() => Date.now());
  const running = progress.state === 'running';
  const firstSync = seller.lastSyncedAt === null;
  const fraction = progress.pagesTotal ? Math.min(1, progress.pagesDone / progress.pagesTotal) : null;

  let headline: string;
  if (running) {
    headline = progress.pagesTotal
      ? `Syncing · page ${Math.min(progress.pagesDone + 1, progress.pagesTotal)} of ${progress.pagesTotal}`
      : 'Syncing';
  } else if (progress.state === 'cancelled') {
    headline = `Paused at page ${progress.pagesDone}`;
  } else if (progress.state === 'error') {
    headline = "Sync didn't finish";
  } else if (seller.itemCount !== null && seller.totalListings !== null) {
    headline = `${formatCount(seller.itemCount)} electronic vinyl of ${formatCount(seller.totalListings)} listings`;
  } else {
    headline = syncLabel(seller, now, isStale(seller.lastSyncedAt, now));
  }

  return (
    <View style={{ gap: spacing.sm }}>
      <Text style={[type.secondary, { color: colors.secondary }]}>{sellerStats({ rating: seller.rating, itemCount: seller.itemCount })}</Text>

      <View testID="sync-status" accessibilityLiveRegion="polite">
        <Text style={[type.rowTitle, { color: colors.text }]}>{headline}</Text>
        {running || progress.state === 'cancelled' || progress.state === 'error' ? (
          <Text style={[type.secondary, { color: colors.secondary, marginTop: 2 }]}>
            {formatCount(progress.kept)} kept · {formatCount(progress.dropped)} skipped
          </Text>
        ) : null}
      </View>

      {running ? (
        <View
          accessibilityRole="progressbar"
          accessibilityValue={fraction === null ? undefined : { min: 0, max: 100, now: Math.round(fraction * 100) }}
          style={{ height: 6, borderRadius: 3, backgroundColor: colors.raised, overflow: 'hidden' }}
        >
          <View style={{ height: 6, width: `${Math.round((fraction ?? 0.05) * 100)}%`, backgroundColor: colors.accent }} />
        </View>
      ) : null}

      {progress.state === 'error' ? (
        <Text style={[type.secondary, { color: colors.error }]}>{progress.error ?? "Sync didn't finish."}</Text>
      ) : null}

      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        {running ? <Action testID="sync-cancel" label="Cancel" onPress={onCancel} /> : null}
        {!running && progress.state === 'cancelled' ? <Action testID="sync-resume" label="Resume" primary onPress={onResume} /> : null}
        {!running && progress.state === 'error' ? <Action testID="sync-retry" label="Retry" primary onPress={onRetry} /> : null}
        {!running && progress.state !== 'cancelled' && progress.state !== 'error' && !firstSync ? (
          <Action testID="sync-full-refresh" label="Full refresh" onPress={onFullRefresh} />
        ) : null}
      </View>
    </View>
  );
}
