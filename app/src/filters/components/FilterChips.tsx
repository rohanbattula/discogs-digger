import { Pressable, ScrollView, Text } from 'react-native';

import { colors, layout, radii, spacing, type } from '../../theme/tokens';
import { activeChips, type FilterAction, type Filters } from '../state';

interface Props {
  filters: Filters;
  currency: string;
  /** Opens the filter panel. */
  onOpenPanel: () => void;
  dispatch: (a: FilterAction) => void;
}

/** Row along the top: a Filters button, then one chip per active filter (FR-4.4). */
export function FilterChips({ filters, currency, onOpenPanel, dispatch }: Props) {
  const chips = activeChips(filters, currency);
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingHorizontal: spacing.lg, gap: spacing.sm, alignItems: 'center' }}
      style={{ flexGrow: 0 }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={chips.length ? `Filters, ${chips.length} active` : 'Filters'}
        onPress={onOpenPanel}
        style={{
          height: 38,
          minWidth: layout.minTouch,
          paddingHorizontal: spacing.md,
          borderRadius: radii.chip,
          justifyContent: 'center',
          backgroundColor: chips.length ? colors.raised : colors.accent,
        }}
        hitSlop={3}
      >
        <Text style={[type.secondary, { fontWeight: '600', color: chips.length ? colors.accent : colors.onAccent }]}>
          {chips.length ? `Filters · ${chips.length}` : 'Filters'}
        </Text>
      </Pressable>
      {chips.map((c) => (
        <Pressable
          key={c.key}
          accessibilityRole="button"
          accessibilityLabel={`${c.label}, edit filters`}
          accessibilityActions={[{ name: 'clear', label: `Remove ${c.label}` }]}
          onAccessibilityAction={() => dispatch(c.clear)}
          onPress={onOpenPanel}
          onLongPress={() => dispatch(c.clear)}
          hitSlop={3}
          style={{
            height: 38,
            paddingLeft: spacing.md,
            borderRadius: radii.chip,
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: colors.accent,
          }}
        >
          <Text style={[type.secondary, { fontWeight: '500', color: colors.onAccent }]}>{c.label}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Remove ${c.label}`}
            onPress={() => dispatch(c.clear)}
            hitSlop={4}
            style={{ width: 34, height: 38, alignItems: 'center', justifyContent: 'center' }}
          >
            <Text style={[type.secondary, { color: colors.onAccent }]}>×</Text>
          </Pressable>
        </Pressable>
      ))}
    </ScrollView>
  );
}
