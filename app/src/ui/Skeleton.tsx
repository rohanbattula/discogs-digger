import { useEffect } from 'react';
import { DimensionValue, StyleProp, ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { colors, radii } from '../theme/tokens';

interface SkeletonProps {
  width: DimensionValue;
  height: number;
  radius?: number;
  /** Pulse the placeholder. Ignored when Reduce Motion is on. */
  shimmer?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * Grey placeholder block. The shimmer is an opacity loop on the UI thread
 * (reanimated), and is off when Reduce Motion is on (FR-8.4).
 */
export function Skeleton({ width, height, radius = 4, shimmer = true, style }: SkeletonProps) {
  const reduce = useReducedMotion();
  const animate = shimmer && !reduce;
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (!animate) {
      opacity.value = 1;
      return;
    }
    opacity.value = withRepeat(
      withSequence(withTiming(0.55, { duration: 800 }), withTiming(1, { duration: 800 })),
      -1,
    );
    return () => {
      opacity.value = 1;
    };
  }, [animate, opacity]);

  const animated = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ width, height, borderRadius: radius, backgroundColor: colors.raised }, animated, style]}
    />
  );
}

/** Artwork square; same size as the real artwork so nothing shifts (FR-8.2). */
export function SkeletonArtwork({
  size,
  radius = radii.gridArt,
  shimmer,
  style,
}: {
  size: number;
  radius?: number;
  shimmer?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return <Skeleton width={size} height={size} radius={radius} shimmer={shimmer} style={style} />;
}

/** One text line; `lineHeight` should match the real text's line box. */
export function SkeletonText({
  width,
  lineHeight = 16,
  shimmer,
  style,
}: {
  width: DimensionValue;
  lineHeight?: number;
  shimmer?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return <Skeleton width={width} height={lineHeight} radius={4} shimmer={shimmer} style={style} />;
}

export function SkeletonChip({
  width = 64,
  height = 24,
  shimmer,
  style,
}: {
  width?: number;
  height?: number;
  shimmer?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return <Skeleton width={width} height={height} radius={radii.chip} shimmer={shimmer} style={style} />;
}
