import { ReactNode } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useMiniPlayerInset } from '../player/inset';
import { colors, layout, spacing, type } from '../theme/tokens';
import { CompactTitleBar, useCollapsingTitle } from '../ui/CollapsingTitle';

interface Props {
  title: string;
  right?: ReactNode;
  children?: ReactNode;
}

/**
 * Large-title screen (NFR-15): the title collapses into a bar as you scroll,
 * and `right` stays reachable in that bar. Bottom padding clears the
 * mini-player and tab bar.
 */
export function ScreenShell({ title, right, children }: Props) {
  const insets = useSafeAreaInsets();
  const miniInset = useMiniPlayerInset();
  const { y, onScroll, collapsed } = useCollapsingTitle();
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        style={{ flex: 1 }}
        contentInsetAdjustmentBehavior="never"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{
          paddingTop: insets.top + spacing.md,
          paddingHorizontal: spacing.xl,
          paddingBottom: layout.tabBarHeight + miniInset + spacing.xxl,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text accessibilityRole="header" style={[type.largeTitle, { color: colors.text }]}>
            {title}
          </Text>
          {collapsed ? null : right}
        </View>
        {children}
      </ScrollView>
      <CompactTitleBar title={title} y={y} right={collapsed ? right : undefined} />
    </View>
  );
}
