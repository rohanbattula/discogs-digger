import { View } from 'react-native';

import { radii, spacing } from '../theme/tokens';
import { Skeleton, SkeletonChip, SkeletonText } from './Skeleton';

/** Same geometry as ReleaseDetailView's top section so nothing shifts on load. */
export function ReleaseDetailSkeleton() {
  return (
    <View>
      <Skeleton width={300} height={300} radius={radii.gridArt} style={{ alignSelf: 'center', marginTop: spacing.sm }} />
      <View style={{ paddingHorizontal: spacing.xl, paddingTop: spacing.lg, gap: spacing.sm }}>
        <SkeletonText width={220} lineHeight={24} />
        <SkeletonText width={150} />
        <SkeletonText width={190} lineHeight={14} />
        <View style={{ flexDirection: 'row', gap: 6, marginTop: spacing.sm }}>
          <SkeletonChip width={44} />
          <SkeletonChip width={36} />
          <SkeletonChip width={72} />
        </View>
      </View>
      <View style={{ marginTop: spacing.xl }}>
        {[150, 110, 170, 130].map((w) => (
          <View key={w} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, height: 52, paddingHorizontal: spacing.xl }}>
            <Skeleton width={24} height={14} />
            <Skeleton width={w} height={16} />
          </View>
        ))}
      </View>
    </View>
  );
}
