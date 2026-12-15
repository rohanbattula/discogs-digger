import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { BlurView } from 'expo-blur';
import { ColorValue, StyleSheet, View } from 'react-native';
import { colors, layout, type } from '../../theme/tokens';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const tab = (title: string, icon: IconName) => ({
  title,
  tabBarIcon: ({ color, size }: { color: ColorValue; size: number }) => (
    <Ionicons name={icon} size={size} color={color as string} />
  ),
});

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.bg },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.tertiary,
        // NFR-15: the tab bar blurs what scrolls under it, like the mini-player.
        tabBarBackground: () => (
          <>
            <BlurView intensity={40} tint="dark" style={StyleSheet.absoluteFill} />
            <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.tabBar }]} />
          </>
        ),
        tabBarLabelStyle: type.tabLabel,
        tabBarStyle: {
          position: 'absolute',
          height: layout.tabBarHeight,
          backgroundColor: 'transparent',
          elevation: 0,
          borderTopColor: colors.hairline,
          borderTopWidth: 1,
        },
      }}
    >
      <Tabs.Screen name="index" options={tab('Home', 'home-outline')} />
      <Tabs.Screen name="search" options={tab('Search', 'search-outline')} />
      <Tabs.Screen name="crate" options={tab('Crate', 'heart-outline')} />
      <Tabs.Screen name="settings" options={tab('Settings', 'settings-outline')} />
    </Tabs>
  );
}
