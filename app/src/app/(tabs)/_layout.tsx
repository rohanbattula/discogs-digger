import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { ColorValue, View } from 'react-native';

import { MiniPlayerSlot } from '../../components/MiniPlayerSlot';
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
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Tabs
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: colors.bg },
          tabBarActiveTintColor: colors.accent,
          tabBarInactiveTintColor: colors.tertiary,
          tabBarLabelStyle: type.tabLabel,
          tabBarStyle: {
            position: 'absolute',
            height: layout.tabBarHeight,
            backgroundColor: colors.tabBar,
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
      <MiniPlayerSlot />
    </View>
  );
}
