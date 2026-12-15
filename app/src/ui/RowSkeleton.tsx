import { View } from 'react-native';

import { radii, spacing } from '../theme/tokens';
import { Skeleton, SkeletonText } from './Skeleton';

/** Placeholder for a thumbnail-and-two-lines row, for Search and the Crate (FR-8.6). */
export function RowSkeleton({ thumb = 52 }: { thumb?: number }) {
  return (
    <View style={{ minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm }}>
      <Skeleton width={thumb} height={thumb} radius={radii.listArt} />
      <View style={{ flex: 1, gap: 6 }}>
        <SkeletonText width="60%" lineHeight={16} />
        <SkeletonText width="40%" lineHeight={14} />
        <SkeletonText width="30%" lineHeight={13} />
      </View>
    </View>
  );
}

export function RowSkeletons({ count = 6 }: { count?: number }) {
  return (
    <View>
      {Array.from({ length: count }, (_, i) => (
        <RowSkeleton key={i} />
      ))}
    </View>
  );
}
