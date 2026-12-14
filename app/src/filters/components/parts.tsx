import { Pressable, Switch, Text, View, type ViewStyle } from 'react-native';

import { colors, layout, radii, spacing, type } from '../../theme/tokens';

interface PillProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  count?: number;
}

/** A selectable pill. 38pt tall with a hit slop that brings the target to 44pt. */
export function Pill({ label, selected, onPress, count }: PillProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      hitSlop={3}
      onPress={onPress}
      style={{
        height: 38,
        paddingHorizontal: spacing.md,
        borderRadius: radii.chip,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: selected ? colors.accent : colors.raised,
      }}
    >
      <Text style={[type.secondary, { fontWeight: '500', color: selected ? colors.onAccent : colors.text }]}>
        {label}
      </Text>
      {count !== undefined && (
        <Text style={[type.caption, { color: selected ? colors.onAccent : colors.tertiary }]}>{count}</Text>
      )}
    </Pressable>
  );
}

export function SectionTitle({ children, first }: { children: string; first?: boolean }) {
  return (
    <Text accessibilityRole="header" style={[type.section, { color: colors.text, marginTop: first ? spacing.lg : 26, marginBottom: 10 }]}>
      {children}
    </Text>
  );
}

export function Wrap({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }, style]}>{children}</View>;
}

export function ToggleRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <View style={{ minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md }}>
      <Text style={[type.body, { color: colors.text, flex: 1 }]}>{label}</Text>
      <Switch
        accessibilityLabel={label}
        value={value}
        onValueChange={onChange}
        trackColor={{ false: colors.hairline, true: colors.accent }}
        thumbColor="#FFFFFF"
      />
    </View>
  );
}

/** Segmented control for grade minimums. */
export function Segmented<T extends string | null>({
  options,
  value,
  onPick,
}: {
  options: { label: string; value: T }[];
  value: T;
  onPick: (v: T) => void;
}) {
  return (
    <View style={{ flexDirection: 'row', padding: 2, borderRadius: 10, backgroundColor: colors.raised }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.label}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => onPick(o.value)}
            style={{
              flex: 1,
              minHeight: layout.minTouch,
              borderRadius: 8,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: on ? colors.accent : 'transparent',
            }}
          >
            <Text style={[type.secondary, { fontWeight: '600', color: on ? colors.onAccent : colors.secondary }]}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
