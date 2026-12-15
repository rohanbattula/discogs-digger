import { Text, View } from 'react-native';

import { colors } from '../theme/tokens';
import { initials } from './format';

const TONES = ['#3B5B8C', '#7A4B8C', '#2F7A6B', '#8C5B3B', '#6B6F2F', '#8C3B55'];

function toneFor(username: string): string {
  let h = 0;
  for (const ch of username.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return TONES[h % TONES.length];
}

/** Round initials on a colour picked from the name (Home.dc.html). Profile photos are not used: Discogs' default one is a grey silhouette. */
export function SellerAvatar({ username, size = 56 }: { username: string; url?: string | null; size?: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: toneFor(username),
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: colors.text, fontSize: Math.round(size * 0.32), fontWeight: '700' }}>{initials(username)}</Text>
    </View>
  );
}
