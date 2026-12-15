import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { colors, layout, radii, spacing, type } from '../../theme/tokens';

interface Props {
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
}

export function SearchField({ value, onChangeText, placeholder = 'Search artist, title, label' }: Props) {
  // Uncontrolled: the value lives in filter state, and a controlled field re-renders on every key and drops
  // characters typed right after focus. A change from outside (Reset, a saved Dig) is written into the field.
  const [shown, setShown] = useState({ epoch: 0, text: value });
  const typed = useRef(value);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [has, setHas] = useState(value.length > 0);
  useEffect(() => {
    if (value === typed.current) return;
    typed.current = value;
    setHas(value.length > 0);
    setShown((s) => ({ epoch: s.epoch + 1, text: value }));
  }, [value]);
  const change = (v: string) => {
    typed.current = v;
    setHas(v.length > 0);
    onChangeText(v);
  };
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
        key={shown.epoch}
        ref={input}
        accessibilityLabel="Search this seller"
        defaultValue={shown.text}
        onChangeText={change}
        placeholder={placeholder}
        placeholderTextColor={colors.tertiary}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        clearButtonMode="never"
        style={[type.body, { flex: 1, color: colors.text, minHeight: layout.minTouch, padding: 0 }]}
      />
      {has && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Clear search"
          onPress={() => {
            input.current?.clear();
            change('');
          }}
          style={{ width: layout.minTouch, height: layout.minTouch, alignItems: 'center', justifyContent: 'center' }}
        >
          <Text style={[type.rowTitle, { color: colors.secondary }]}>×</Text>
        </Pressable>
      )}
    </View>
  );
}
