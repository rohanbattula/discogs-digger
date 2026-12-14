import { Pressable, Text, TextInput, View } from 'react-native';

import { colors, layout, radii, spacing, type } from '../../theme/tokens';

interface Props {
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
}

export function SearchField({ value, onChangeText, placeholder = 'Search artist, title, label' }: Props) {
  return (
    <View
      style={{
        minHeight: layout.minTouch,
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: radii.button,
        backgroundColor: colors.raised,
        paddingLeft: spacing.md,
      }}
    >
      <TextInput
        accessibilityLabel="Search this seller"
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.tertiary}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        clearButtonMode="never"
        style={[type.body, { flex: 1, color: colors.text, minHeight: layout.minTouch, padding: 0 }]}
      />
      {value.length > 0 && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Clear search"
          onPress={() => onChangeText('')}
          style={{ width: layout.minTouch, height: layout.minTouch, alignItems: 'center', justifyContent: 'center' }}
        >
          <Text style={[type.rowTitle, { color: colors.secondary }]}>×</Text>
        </Pressable>
      )}
    </View>
  );
}
