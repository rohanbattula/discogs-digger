import { PropsWithChildren, ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';

import { colors, layout, radii, spacing, type } from '../theme/tokens';

export function Section({ title, children }: PropsWithChildren<{ title: string }>) {
  return (
    <View style={{ marginTop: spacing.xxl }}>
      <Text accessibilityRole="header" style={[type.caption, { color: colors.tertiary, marginBottom: spacing.sm, textTransform: 'uppercase' }]}>
        {title}
      </Text>
      <View style={{ borderRadius: radii.card, backgroundColor: colors.surface, overflow: 'hidden' }}>{children}</View>
    </View>
  );
}

export function Row({ label, children, last, testID }: { label: string; children?: ReactNode; last?: boolean; testID?: string }) {
  return (
    <View
      testID={testID}
      style={{
        minHeight: 52,
        flexDirection: 'row',
        // At large text sizes the control drops under its label instead of squeezing it.
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: spacing.lg,
        paddingVertical: spacing.sm,
        columnGap: spacing.md,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: colors.hairline,
      }}
    >
      <Text style={[type.body, { color: colors.text, flexShrink: 1, flexGrow: 1 }]}>{label}</Text>
      {children}
    </View>
  );
}

function StepButton({ label, accessibilityLabel, onPress, disabled }: { label: string; accessibilityLabel: string; onPress: () => void; disabled: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      disabled={disabled}
      onPress={onPress}
      style={{
        width: layout.minTouch,
        height: layout.minTouch,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.35 : 1,
      }}
    >
      <Text style={[type.section, { color: colors.accent }]}>{label}</Text>
    </Pressable>
  );
}

export function Stepper({
  label,
  value,
  unit,
  min,
  max,
  step,
  onChange,
  last,
  testID,
}: {
  testID?: string;
  label: string;
  value: number;
  unit: string;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  last?: boolean;
}) {
  return (
    <Row label={label} last={last} testID={testID}>
      <View accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ min, max, now: value, text: `${value}${unit}` }} style={{ flexDirection: 'row', alignItems: 'center' }}>
        <StepButton label="−" accessibilityLabel={`Decrease ${label}`} disabled={value <= min} onPress={() => onChange(Math.max(min, value - step))} />
        <Text maxFontSizeMultiplier={1.3} style={[type.body, { color: colors.text, minWidth: 56, textAlign: 'center' }]}>
          {value}
          {unit}
        </Text>
        <StepButton label="+" accessibilityLabel={`Increase ${label}`} disabled={value >= max} onPress={() => onChange(Math.min(max, value + step))} />
      </View>
    </Row>
  );
}

export function Segmented<T extends string>({ options, value, onChange, testID }: { options: readonly T[]; value: T; onChange: (v: T) => void; testID?: string }) {
  return (
    <View style={{ flexDirection: 'row', flexShrink: 0, backgroundColor: colors.raised, borderRadius: radii.button, padding: 2 }}>
      {options.map((o) => {
        const on = o === value;
        return (
          <Pressable
            key={o}
            testID={testID ? `${testID}-${o}` : undefined}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o)}
            style={{
              minWidth: 56,
              minHeight: layout.minTouch - 4,
              paddingHorizontal: spacing.md,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: radii.button - 2,
              backgroundColor: on ? '#3A3A40' : 'transparent',
            }}
          >
            <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={[type.secondary, { color: on ? colors.text : colors.secondary, fontWeight: '600' }]}>
              {o}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
