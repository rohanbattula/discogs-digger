import { Text, View } from 'react-native';

import { Button } from '../components/Button';
import { colors, spacing, type } from '../theme/tokens';

interface Props {
  /** Plain-language reason, e.g. "You're offline". */
  title: string;
  body?: string;
  actionLabel?: string;
  onAction: () => void;
  busy?: boolean;
}

/** A record with a slash across it, drawn from plain views. */
function Illustration() {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: 96, height: 96 }}>
      <View
        style={{
          width: 96,
          height: 96,
          borderRadius: 48,
          backgroundColor: colors.raised,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <View
          style={{
            width: 36,
            height: 36,
            borderRadius: 18,
            backgroundColor: colors.hairline,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.bg }} />
        </View>
      </View>
      <View
        style={{
          position: 'absolute',
          left: -6,
          top: 45,
          width: 108,
          height: 6,
          borderRadius: 3,
          backgroundColor: colors.accent,
          transform: [{ rotate: '-35deg' }],
        }}
      />
    </View>
  );
}

/** FR-8.9: only when the screen can show nothing at all. */
export function FullScreenError({ title, body, actionLabel = 'Retry', onAction, busy }: Props) {
  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        padding: spacing.xxl,
        gap: spacing.md,
        backgroundColor: colors.bg,
      }}
    >
      <Illustration />
      <Text accessibilityRole="header" style={[type.section, { color: colors.text, textAlign: 'center', marginTop: spacing.md }]}>
        {title}
      </Text>
      {!!body && <Text style={[type.body, { color: colors.secondary, textAlign: 'center' }]}>{body}</Text>}
      <View style={{ alignSelf: 'stretch', marginTop: spacing.md }}>
        <Button label={busy ? 'Working…' : actionLabel} onPress={onAction} disabled={busy} />
      </View>
    </View>
  );
}
