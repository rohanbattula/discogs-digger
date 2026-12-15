import { ReactNode, useCallback, useState } from 'react';
import { NativeScrollEvent, NativeSyntheticEvent, View } from 'react-native';
import Animated, { Extrapolation, interpolate, SharedValue, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, spacing, type } from '../theme/tokens';

/** How far the list scrolls before the large title is gone and the compact one is in (NFR-15). */
export const COLLAPSE_AT = 36;
const FADE = 14;
export const TITLE_BAR_HEIGHT = 44;

/**
 * Scroll position for a collapsing large title. Pass `onScroll` to any
 * scrollable (set scrollEventThrottle={16}); `y` drives the compact title
 * and `collapsed` flips once it is showing.
 */
export function useCollapsingTitle() {
  const y = useSharedValue(0);
  const [collapsed, setCollapsed] = useState(false);
  const onScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const offset = e.nativeEvent.contentOffset.y;
      y.set(offset);
      const next = offset > COLLAPSE_AT;
      setCollapsed((cur) => (cur === next ? cur : next));
    },
    [y],
  );
  return { y, onScroll, collapsed };
}

function useFadeIn(y: SharedValue<number>) {
  return useAnimatedStyle(() => ({
    opacity: interpolate(y.value, [COLLAPSE_AT - FADE, COLLAPSE_AT + FADE], [0, 1], Extrapolation.CLAMP),
  }));
}

/** The small title that fades in as the large one scrolls away; place it in a bar of your own. */
export function CompactTitle({ title, y }: { title: string; y: SharedValue<number> }) {
  const fade = useFadeIn(y);
  return (
    <Animated.Text
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      numberOfLines={1}
      pointerEvents="none"
      style={[type.rowTitle, { color: colors.text, textAlign: 'center', fontSize: 17 }, fade]}
    >
      {title}
    </Animated.Text>
  );
}

/**
 * A bar over the top of a screen: transparent while the large title shows,
 * solid with the compact title once it has scrolled away. `right` stays put
 * in the corner (controls that belong next to the title).
 */
export function CompactTitleBar({ title, y, right }: { title: string; y: SharedValue<number>; right?: ReactNode }) {
  const insets = useSafeAreaInsets();
  const fade = useFadeIn(y);
  return (
    <View
      pointerEvents="box-none"
      style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top + TITLE_BAR_HEIGHT, paddingTop: insets.top }}
    >
      <Animated.View
        pointerEvents="none"
        style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.bg, borderBottomWidth: 1, borderBottomColor: colors.hairline }, fade]}
      />
      <View pointerEvents="box-none" style={{ height: TITLE_BAR_HEIGHT, justifyContent: 'center', paddingHorizontal: spacing.xl }}>
        <CompactTitle title={title} y={y} />
        {right ? <View pointerEvents="box-none" style={{ position: 'absolute', right: spacing.md, top: 0, bottom: 0, justifyContent: 'center' }}>{right}</View> : null}
      </View>
    </View>
  );
}
