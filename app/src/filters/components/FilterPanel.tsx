import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { currencySymbol } from '../../fx/rates';
import type { Grade } from '../../model/types';
import { colors, layout, radii, spacing, type } from '../../theme/tokens';
import { decadesIn, type Facets } from '../engine';
import {
  EDITION_OPTIONS,
  FORMAT_OPTIONS,
  decadeRange,
  type FilterAction,
  type Filters,
} from '../state';
import { FacetPills, Pill, Segmented, SectionTitle, ToggleRow, Wrap } from './parts';

interface Props {
  filters: Filters;
  facets: Facets;
  dispatch: (a: FilterAction) => void;
  /** Results with the current filters. */
  resultCount: number;
  currency: string;
  onDone: () => void;
  /** Shown only when given; the Dig name dialog belongs to the caller. */
  onSaveDig?: () => void;
  /** Under the title, e.g. the seller's name. */
  subtitle?: string;
}

const MEDIA_OPTIONS: { label: string; value: Grade | null }[] = [
  { label: 'Any', value: null },
  { label: 'G+', value: 'G+' },
  { label: 'VG', value: 'VG' },
  { label: 'VG+', value: 'VG+' },
  { label: 'NM', value: 'NM' },
  { label: 'M', value: 'M' },
];

const MAX_STYLES = 24;
const MAX_COUNTRIES = 12;
const MAX_LABEL_SUGGESTIONS = 6;
const MIN_YEAR = 1900;
const MAX_YEAR = 2100;

function parseYear(s: string): number | null {
  const n = parseInt(s, 10);
  return Number.isFinite(n) && n >= MIN_YEAR && n <= MAX_YEAR ? n : null;
}

function parseAmount(s: string): number | null {
  const n = parseFloat(s.replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function AmountInput({
  label,
  placeholder,
  value,
  onCommit,
  parse = parseAmount,
  integer,
  testID,
}: {
  label: string;
  placeholder: string;
  value: number | null;
  onCommit: (v: number | null) => void;
  parse?: (s: string) => number | null;
  integer?: boolean;
  testID?: string;
}) {
  // Uncontrolled: a controlled value re-renders on every key and drops characters typed right after focus.
  // The filter follows each key; a change from outside (a decade pill, Reset) is written into the field.
  const [shown, setShown] = useState({ epoch: 0, text: value === null ? '' : String(value) });
  const typed = useRef(shown.text);
  useEffect(() => {
    if (parse(typed.current) === value) return;
    typed.current = value === null ? '' : String(value);
    setShown((s) => ({ epoch: s.epoch + 1, text: typed.current }));
  }, [value, parse]);
  const change = (t: string) => {
    typed.current = t;
    const v = parse(t);
    if (v !== value) onCommit(v);
  };
  return (
    <View
      style={{
        flex: 1,
        minHeight: layout.minTouch,
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.sm,
        paddingHorizontal: spacing.md,
        borderRadius: 10,
        backgroundColor: colors.raised,
      }}
    >
      <Text style={[type.secondary, { color: colors.tertiary }]}>{label}</Text>
      <TextInput
        key={shown.epoch}
        testID={testID}
        accessibilityLabel={label}
        keyboardType={integer ? 'number-pad' : 'decimal-pad'}
        defaultValue={shown.text}
        placeholder={placeholder}
        placeholderTextColor={colors.tertiary}
        onChangeText={change}
        style={[type.body, { flex: 1, minHeight: layout.minTouch, padding: 0, color: colors.text }]}
      />
    </View>
  );
}

/** The contents of the filter sheet (FilterPanel.dc.html). The caller supplies the sheet itself. */
export function FilterPanel({ filters: f, facets, dispatch, resultCount, currency, onDone, onSaveDig, subtitle }: Props) {
  const [labelText, setLabelText] = useState('');
  const labelInput = useRef<ComponentRef<typeof TextInput>>(null);
  const sym = currencySymbol(currency).trim();
  const decades = decadesIn(facets.yearSpan);
  const [moreLabels, setMoreLabels] = useState(false);
  const labelMatches = facets.labels
    .filter((l) => !f.labels.includes(l.value))
    .filter((l) => !labelText.trim() || l.value.toLowerCase().includes(labelText.trim().toLowerCase()));
  const suggestions = moreLabels ? labelMatches : labelMatches.slice(0, MAX_LABEL_SUGGESTIONS);

  const addLabel = (name: string) => {
    const v = name.trim();
    if (v && !f.labels.some((l) => l.toLowerCase() === v.toLowerCase())) dispatch({ type: 'toggleLabel', value: v });
    setLabelText('');
    labelInput.current?.clear();
  };

  const decadeOn = (d: number) => f.yearMin === d && f.yearMax === d + 9;

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <View
        style={{
          height: 56,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottomWidth: 1,
          borderBottomColor: colors.hairline,
        }}
      >
        <Pressable
          testID="filter-reset"
          accessibilityRole="button"
          onPress={() => dispatch({ type: 'reset' })}
          style={{ minWidth: 80, minHeight: layout.minTouch, justifyContent: 'center', paddingHorizontal: spacing.lg }}
        >
          <Text style={[type.body, { color: colors.accent, fontWeight: '500', fontSize: 17 }]}>Reset</Text>
        </Pressable>
        <View style={{ alignItems: 'center', flexShrink: 1 }}>
          <Text accessibilityRole="header" style={[type.rowTitle, { color: colors.text, fontSize: 17 }]}>
            Filters
          </Text>
          {subtitle ? (
            <Text numberOfLines={1} style={[type.caption, { color: colors.secondary }]}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        <Pressable
          testID="filter-done"
          accessibilityRole="button"
          onPress={onDone}
          style={{ minWidth: 80, minHeight: layout.minTouch, justifyContent: 'center', alignItems: 'flex-end', paddingHorizontal: spacing.lg }}
        >
          <Text style={[type.body, { color: colors.accent, fontWeight: '600', fontSize: 17 }]}>Done</Text>
        </Pressable>
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingHorizontal: spacing.xl, paddingBottom: spacing.xxl }}
      >
        {facets.styles.length > 0 && (
          <>
            <SectionTitle first>Style</SectionTitle>
            <FacetPills
              name="style"
              values={facets.styles}
              selected={f.styles}
              limit={MAX_STYLES}
              onToggle={(value) => dispatch({ type: 'toggleStyle', value })}
            />
          </>
        )}

        <SectionTitle first={facets.styles.length === 0}>Format</SectionTitle>
        <Wrap>
          {FORMAT_OPTIONS.map((o) => (
            <Pill key={o} label={o} selected={f.formats.includes(o)} onPress={() => dispatch({ type: 'toggleFormat', value: o })} />
          ))}
        </Wrap>
        <Wrap style={{ marginTop: 10 }}>
          {EDITION_OPTIONS.map((o) => (
            <Pill key={o} label={o} selected={f.editions.includes(o)} onPress={() => dispatch({ type: 'toggleEdition', value: o })} />
          ))}
        </Wrap>

        <SectionTitle>Condition</SectionTitle>
        <Text style={[type.secondary, { color: colors.secondary, marginBottom: 6 }]}>Media minimum</Text>
        <Segmented options={MEDIA_OPTIONS} value={f.minMedia} onPick={(v) => dispatch({ type: 'setMinMedia', value: v })} />
        <Text style={[type.secondary, { color: colors.secondary, marginTop: 14, marginBottom: 6 }]}>Sleeve minimum</Text>
        <Segmented options={MEDIA_OPTIONS} value={f.minSleeve} onPick={(v) => dispatch({ type: 'setMinSleeve', value: v })} />
        <ToggleRow
          label="Include generic or no sleeve"
          value={f.includeGenericSleeve}
          onChange={(v) => dispatch({ type: 'setIncludeGenericSleeve', value: v })}
        />

        <SectionTitle>Price</SectionTitle>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <AmountInput
            testID="filter-price-min"
            label={`Min ${sym}`}
            placeholder="0"
            value={f.priceMin}
            onCommit={(v) => dispatch({ type: 'setPrice', min: v, max: f.priceMax })}
          />
          <AmountInput
            testID="filter-price-max"
            label={`Max ${sym}`}
            placeholder="Any"
            value={f.priceMax}
            onCommit={(v) => dispatch({ type: 'setPrice', min: f.priceMin, max: v })}
          />
        </View>
        {facets.priceSpan && (
          <Text style={[type.caption, { color: colors.tertiary, marginTop: spacing.sm }]}>
            ≈{sym}
            {Math.floor(facets.priceSpan.min)} to ≈{sym}
            {Math.ceil(facets.priceSpan.max)} here
          </Text>
        )}

        {(decades.length > 0 || facets.yearSpan) && (
          <>
            <SectionTitle>Year</SectionTitle>
            <Wrap>
              {decades.map((d) => (
                <Pill
                  key={d}
                  label={`${String(d).slice(2)}s`}
                  selected={decadeOn(d)}
                  onPress={() => {
                    const r = decadeRange(d);
                    dispatch(decadeOn(d) ? { type: 'setYears', min: null, max: null } : { type: 'setYears', min: r.min, max: r.max });
                  }}
                />
              ))}
            </Wrap>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: decades.length > 0 ? 10 : 0 }}>
              <AmountInput
                testID="filter-year-min"
                label="From"
                placeholder={facets.yearSpan ? String(facets.yearSpan.min) : 'Any'}
                value={f.yearMin}
                integer
                parse={parseYear}
                onCommit={(v) => dispatch({ type: 'setYears', min: v, max: f.yearMax })}
              />
              <AmountInput
                testID="filter-year-max"
                label="To"
                placeholder={facets.yearSpan ? String(facets.yearSpan.max) : 'Any'}
                value={f.yearMax}
                integer
                parse={parseYear}
                onCommit={(v) => dispatch({ type: 'setYears', min: f.yearMin, max: v })}
              />
            </View>
          </>
        )}

        <SectionTitle>Label</SectionTitle>
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 6,
            padding: 6,
            borderRadius: 10,
            backgroundColor: colors.raised,
          }}
        >
          {f.labels.map((l) => (
            <Pressable
              key={l}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${l}`}
              onPress={() => dispatch({ type: 'toggleLabel', value: l })}
              style={{ minHeight: 36, paddingHorizontal: 10, borderRadius: 8, justifyContent: 'center', backgroundColor: '#3A3A40' }}
              hitSlop={4}
            >
              <Text style={[type.secondary, { color: colors.text, fontWeight: '500' }]}>{l} ×</Text>
            </Pressable>
          ))}
          <TextInput
            ref={labelInput}
            accessibilityLabel="Add a label"
            placeholder="Add label"
            placeholderTextColor={colors.tertiary}
            onChangeText={setLabelText}
            onSubmitEditing={() => addLabel(labelText)}
            returnKeyType="done"
            autoCapitalize="none"
            autoCorrect={false}
            style={[type.body, { flex: 1, minWidth: 90, minHeight: layout.minTouch, padding: 0, paddingHorizontal: 6, color: colors.text }]}
          />
        </View>
        {suggestions.length > 0 && (
          <Wrap style={{ marginTop: 10 }}>
            {suggestions.map((l) => (
              <Pill key={l.value} testID={`filter-label-${l.value}`} label={l.value} count={l.count} selected={false} onPress={() => addLabel(l.value)} />
            ))}
          </Wrap>
        )}
        {labelMatches.length > MAX_LABEL_SUGGESTIONS && (
          <Pressable
            testID="filter-label-show-all"
            accessibilityRole="button"
            onPress={() => setMoreLabels(!moreLabels)}
            style={{ minHeight: layout.minTouch, justifyContent: 'center' }}
          >
            <Text style={[type.secondary, { color: colors.accent, fontWeight: '600' }]}>
              {moreLabels ? 'Show fewer' : `Show all ${labelMatches.length}`}
            </Text>
          </Pressable>
        )}

        {facets.countries.length > 0 && (
          <>
            <SectionTitle>Country</SectionTitle>
            <FacetPills
              name="country"
              values={facets.countries}
              selected={f.countries}
              limit={MAX_COUNTRIES}
              onToggle={(value) => dispatch({ type: 'toggleCountry', value })}
            />
          </>
        )}

        <SectionTitle>Show</SectionTitle>
        <ToggleRow label="Has playable audio" value={f.hasAudio} onChange={(v) => dispatch({ type: 'setHasAudio', value: v })} />
        <ToggleRow label="New since last visit" value={f.newSinceLastVisit} onChange={(v) => dispatch({ type: 'setNewSinceLastVisit', value: v })} />
        <ToggleRow label="Hide heard" value={f.hideHeard} onChange={(v) => dispatch({ type: 'setHideHeard', value: v })} />
        <ToggleRow label="Show passed" value={f.showPassed} onChange={(v) => dispatch({ type: 'setShowPassed', value: v })} />
      </ScrollView>

      <View
        style={{
          flexDirection: 'row',
          gap: spacing.md,
          padding: spacing.lg,
          borderTopWidth: 1,
          borderTopColor: colors.hairline,
          backgroundColor: colors.surface,
        }}
      >
        {onSaveDig && (
          <Pressable
            testID="filter-save-dig"
            accessibilityRole="button"
            onPress={onSaveDig}
            style={{
              minHeight: 52,
              paddingHorizontal: spacing.lg,
              borderRadius: radii.button,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: colors.raised,
            }}
          >
            <Text style={[type.rowTitle, { color: colors.text }]}>Save as Dig</Text>
          </Pressable>
        )}
        <Pressable
          testID="filter-show-results"
          accessibilityRole="button"
          onPress={onDone}
          style={{
            flex: 1,
            minHeight: 52,
            borderRadius: radii.button,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.accent,
          }}
        >
          <Text style={[type.rowTitle, { fontSize: 17, color: colors.onAccent }]}>
            {resultCount === 1 ? 'Show 1 record' : `Show ${resultCount.toLocaleString('en-US')} records`}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}
