import { Pressable, Text, View } from 'react-native';

import { colors, layout, spacing, type } from '../theme/tokens';

interface Props {
  /** Defaults to "Couldn't load". */
  message?: string;
  onRetry: () => void;
  /** Show a "Retrying…" state while the retry runs. */
  busy?: boolean;
}

/** FR-8.8: replaces one placeholder; the rest of the screen keeps working. */
export function InlineError({ message = "Couldn't load", onRetry, busy }: Props) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: layout.minTouch }}>
      <Text style={[type.secondary, { color: colors.tertiary }]}>
        {busy ? 'Loading…' : `${message} · `}
      </Text>
      {!busy && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${message}. Retry`}
          onPress={onRetry}
          hitSlop={8}
          style={{ minHeight: layout.minTouch, justifyContent: 'center', paddingRight: spacing.sm }}
        >
          <Text style={[type.secondary, { color: colors.accent, fontWeight: '600' }]}>Retry</Text>
        </Pressable>
      )}
    </View>
  );
}
