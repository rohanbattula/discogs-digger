import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';

import { colors, layout, radii, spacing, type } from '../../theme/tokens';
import { SORT_KEYS, SORT_LABELS, defaultDir, type SortDir, type SortKey } from '../state';

interface Props {
  sortKey: SortKey;
  sortDir: SortDir;
  onChange: (key: SortKey, dir: SortDir) => void;
}

const arrow = (d: SortDir) => (d === 'asc' ? '↑' : '↓');

export function SortMenu({ sortKey, sortDir, onChange }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Sort: ${SORT_LABELS[sortKey]}`}
        onPress={() => setOpen(true)}
        hitSlop={{ top: 6, bottom: 6 }}
        style={{ height: 32, paddingHorizontal: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: 6 }}
      >
        <Text style={[type.secondary, { fontWeight: '500', color: colors.accent }]}>
          {SORT_LABELS[sortKey]} {arrow(sortDir)}
        </Text>
      </Pressable>
      <Modal transparent animationType="fade" visible={open} onRequestClose={() => setOpen(false)}>
        <Pressable
          accessibilityLabel="Close sort menu"
          onPress={() => setOpen(false)}
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' }}
        >
          <View
            style={{
              backgroundColor: colors.surface,
              borderTopLeftRadius: radii.sheet,
              borderTopRightRadius: radii.sheet,
              paddingTop: spacing.sm,
              paddingBottom: spacing.xxl,
            }}
          >
            {SORT_KEYS.map((k) => {
              const on = k === sortKey;
              return (
                <Pressable
                  key={k}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  onPress={() => {
                    onChange(k, on ? (sortDir === 'asc' ? 'desc' : 'asc') : defaultDir(k));
                    setOpen(false);
                  }}
                  style={{
                    minHeight: layout.minTouch + 8,
                    paddingHorizontal: spacing.xl,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <Text style={[type.body, { color: on ? colors.accent : colors.text, fontWeight: on ? '600' : '400' }]}>
                    {SORT_LABELS[k]}
                  </Text>
                  {on && <Text style={[type.body, { color: colors.accent }]}>{arrow(sortDir)}</Text>}
                </Pressable>
              );
            })}
          </View>
        </Pressable>
      </Modal>
    </>
  );
}
