import { useState } from 'react';
import { Pressable, Switch, Text, TextInput, View, type ViewStyle } from 'react-native';

import { colors, layout, radii, spacing, type } from '../../theme/tokens';
import type { FacetCount } from '../engine';

interface PillProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  count?: number;
  testID?: string;
}

/** A selectable pill. 38pt tall with a hit slop that brings the target to 44pt. */
export function Pill({ label, selected, onPress, count, testID }: PillProps) {
  return (
    <Pressable
      testID={testID}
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

const fold = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');

/**
 * Pills for a facet with many values (FR-4.1): the most common first, the
 * rest behind "Show all", and a search box once the list outgrows the first
 * view, so every value is reachable. Selected values stay visible.
 */
export function FacetPills({
  name,
  values,
  selected,
  limit,
  onToggle,
}: {
  /** Used for test ids and labels, e.g. "style". */
  name: string;
  values: FacetCount[];
  selected: readonly string[];
  limit: number;
  onToggle: (value: string) => void;
}) {
  const [all, setAll] = useState(false);
  const [text, setText] = useState('');
  const needle = fold(text.trim());
  const searching = needle.length > 0;
  const shown = searching
    ? values.filter((v) => fold(v.value).includes(needle))
    : all
      ? values
      : values.filter((v, i) => i < limit || selected.includes(v.value));
  const hidden = values.length - limit;
  return (
    <View style={{ gap: 10 }}>
      {hidden > 0 && (
        <TextInput
          testID={`filter-${name}-search`}
          accessibilityLabel={`Search ${name}s`}
          placeholder={`Search ${values.length} ${name}s`}
          placeholderTextColor={colors.tertiary}
          value={text}
          onChangeText={setText}
          autoCapitalize="none"
          autoCorrect={false}
          clearButtonMode="while-editing"
          style={[type.body, { minHeight: layout.minTouch, paddingHorizontal: spacing.md, borderRadius: 10, backgroundColor: colors.raised, color: colors.text }]}
        />
      )}
      <Wrap>
        {shown.map((v) => (
          <Pill
            key={v.value}
            testID={`filter-${name}-${v.value}`}
            label={v.value}
            count={v.count}
            selected={selected.includes(v.value)}
            onPress={() => onToggle(v.value)}
          />
        ))}
        {shown.length === 0 && <Text style={[type.secondary, { color: colors.tertiary }]}>No {name} matches</Text>}
      </Wrap>
      {hidden > 0 && !searching && (
        <Pressable
          testID={`filter-${name}-show-all`}
          accessibilityRole="button"
          onPress={() => setAll(!all)}
          style={{ minHeight: layout.minTouch, justifyContent: 'center' }}
        >
          <Text style={[type.secondary, { color: colors.accent, fontWeight: '600' }]}>{all ? 'Show fewer' : `Show all ${values.length}`}</Text>
        </Pressable>
      )}
    </View>
  );
}
