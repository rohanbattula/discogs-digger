import { useState } from 'react';
import { Keyboard, Modal, Pressable, Text, TextInput, View } from 'react-native';

import { FilterPanel, summarizeFilters, type Facets, type FilterAction, type Filters } from '../filters';
import { Button } from '../components/Button';
import { colors, layout, radii, spacing, type } from '../theme/tokens';

interface Props {
  visible: boolean;
  filters: Filters;
  facets: Facets;
  dispatch: (a: FilterAction) => void;
  resultCount: number;
  currency: string;
  onClose: () => void;
  /** Saves the current filters under a name. */
  onSaveDig: (name: string) => void;
  /** Shown under the panel title: the seller's name. */
  subtitle?: string;
}

/** The filter panel as a sheet, with the Save as Dig name prompt (FR-4.5). */
export function FilterSheet({ visible, filters, facets, dispatch, resultCount, currency, onClose, onSaveDig, subtitle }: Props) {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');

  const startSave = () => {
    setName(summarizeFilters(filters, currency));
    setNaming(true);
  };
  const save = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    onSaveDig(trimmed);
    setNaming(false);
    onClose(); // the toast sits under an open sheet, so close it
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <FilterPanel
        filters={filters}
        facets={facets}
        dispatch={dispatch}
        resultCount={resultCount}
        currency={currency}
        onDone={onClose}
        onSaveDig={startSave}
        subtitle={subtitle}
      />
      {naming ? (
        <Pressable
          accessible={false}
          onPress={Keyboard.dismiss}
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: 0,
            right: 0,
            backgroundColor: 'rgba(0,0,0,0.55)',
            justifyContent: 'center',
            padding: spacing.xl,
          }}
        >
          <View style={{ backgroundColor: colors.surface, borderRadius: radii.card, padding: spacing.lg, gap: spacing.md }}>
            <Text accessibilityRole="header" style={[type.section, { color: colors.text }]}>
              Save as Dig
            </Text>
            <TextInput
              accessibilityLabel="Dig name"
              autoFocus
              defaultValue={name}
              onChangeText={setName}
              onSubmitEditing={save}
              returnKeyType="done"
              selectTextOnFocus
              placeholderTextColor={colors.tertiary}
              style={[
                type.body,
                { minHeight: layout.minTouch, paddingHorizontal: spacing.md, borderRadius: radii.button, backgroundColor: colors.raised, color: colors.text },
              ]}
            />
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm }}>
              <Button variant="plain" label="Cancel" onPress={() => setNaming(false)} />
              <Button variant="plain" label="Save" onPress={save} disabled={!name.trim()} />
            </View>
          </View>
        </Pressable>
      ) : null}
    </Modal>
  );
}

/** Small pill button used in the toolbar. */
export function ToolbarButton({
  label,
  onPress,
  primary,
  selected,
  accessibilityLabel,
  testID,
}: {
  label: string;
  onPress: () => void;
  primary?: boolean;
  /** Toggle state; omit for a plain button. */
  selected?: boolean;
  accessibilityLabel?: string;
  testID?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      testID={testID}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={selected === undefined ? undefined : { selected }}
      onPress={onPress}
      style={{
        minHeight: layout.minTouch,
        paddingHorizontal: spacing.lg,
        borderRadius: radii.button,
        justifyContent: 'center',
        backgroundColor: primary ? colors.accent : colors.raised,
        borderWidth: selected ? 1.5 : 0,
        borderColor: colors.accent,
      }}
    >
      <Text style={[type.rowTitle, { color: primary ? colors.onAccent : selected ? colors.accent : colors.text }]}>{label}</Text>
    </Pressable>
  );
}
