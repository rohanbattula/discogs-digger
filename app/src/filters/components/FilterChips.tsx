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

/** The button that opens the filter panel; sits beside the search field. */
export function FiltersButton({ count, onPress }: { count: number; onPress: () => void }) {
  return (
    <Pressable
      testID="seller-filters"
      accessibilityRole="button"
      accessibilityLabel={count ? `Filters, ${count} active` : 'Filters'}
      onPress={onPress}
      style={{
        height: layout.minTouch,
        paddingHorizontal: spacing.lg,
        borderRadius: radii.button,
        justifyContent: 'center',
        backgroundColor: count ? colors.raised : colors.accent,
      }}
    >
      <Text style={[type.rowTitle, { color: count ? colors.accent : colors.onAccent }]}>{count ? `Filters · ${count}` : 'Filters'}</Text>
    </Pressable>
  );
}

/** One chip per active filter (FR-4.4); nothing when none is set. */
export function FilterChips({ filters, currency, onOpenPanel, dispatch }: Props) {
  const chips = activeChips(filters, currency);
  if (chips.length === 0) return null;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingHorizontal: spacing.xl, gap: spacing.sm, alignItems: 'center' }}
      style={{ flexGrow: 0 }}
    >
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
