import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet } from 'react-native';

import { colors } from '../theme/tokens';
import { useArtworkTint } from './artworkColor';

/** NFR-16: the artwork's color fading into the app background, behind a full-screen player view. */
export function ArtworkBackdrop({ thumb, fadeTo = 0.78 }: { thumb: string | null; fadeTo?: number }) {
  const tint = useArtworkTint(thumb);
  return (
    <LinearGradient
      pointerEvents="none"
      colors={[tint, colors.bg]}
      locations={[0, fadeTo]}
      style={StyleSheet.absoluteFill}
    />
  );
}
