import { Ionicons } from '@expo/vector-icons';
import { Pressable } from 'react-native';

import { colors, layout } from '../theme/tokens';

/**
 * The back chevron for pushed screens. The glyph sits on the left edge of its 44pt touch target, so it lines
 * up with the screen's horizontal padding.
 */
export function BackButton({ onPress, testID = 'back' }: { onPress: () => void; testID?: string }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel="Back"
      onPress={onPress}
      style={{ width: layout.minTouch, height: layout.minTouch, justifyContent: 'center', alignItems: 'flex-start' }}
    >
      <Ionicons name="chevron-back" size={28} color={colors.accent} />
    </Pressable>
  );
}
