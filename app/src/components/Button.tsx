import { Pressable, Text } from 'react-native';

import { colors, layout, radii, type } from '../theme/tokens';

interface Props {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'plain';
  disabled?: boolean;
  testID?: string;
}

export function Button({ label, onPress, variant = 'primary', disabled, testID }: Props) {
  const primary = variant === 'primary';
  return (
    <Pressable
      accessibilityRole="button"
      testID={testID}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: primary ? 52 : layout.minTouch,
        paddingHorizontal: 16,
        borderRadius: radii.button,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: primary ? colors.accent : 'transparent',
        opacity: disabled ? 0.5 : pressed ? 0.8 : 1,
      })}
    >
      <Text
        style={[
          type.rowTitle,
          { fontSize: 17, color: primary ? colors.onAccent : colors.accent },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}
