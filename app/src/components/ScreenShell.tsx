import { ReactNode } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, layout, spacing, type } from '../theme/tokens';

interface Props {
  title: string;
  right?: ReactNode;
  children?: ReactNode;
}

/** Large-title screen; bottom padding clears the mini-player slot and tab bar. */
export function ScreenShell({ title, right, children }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentInsetAdjustmentBehavior="never"
      contentContainerStyle={{
        paddingTop: insets.top + spacing.md,
        paddingHorizontal: spacing.xl,
        paddingBottom: layout.tabBarHeight + layout.miniPlayerHeight + 40,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text accessibilityRole="header" style={[type.largeTitle, { color: colors.text }]}>
          {title}
        </Text>
        {right}
      </View>
      {children}
    </ScrollView>
  );
}
