import { Image } from 'expo-image';
import { Text, View } from 'react-native';

import { colors, type } from '../theme/tokens';
import { initials } from './format';

export function SellerAvatar({ username, url, size = 44 }: { username: string; url: string | null; size?: number }) {
  const common = { width: size, height: size, borderRadius: size / 2 };
  if (url) return <Image source={{ uri: url }} style={[common, { backgroundColor: colors.raised }]} accessibilityIgnoresInvertColors />;
  return (
    <View style={[common, { backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }]}>
      <Text style={[type.secondary, { color: colors.secondary, fontWeight: '600' }]}>{initials(username)}</Text>
    </View>
  );
}
