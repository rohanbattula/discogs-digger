import { Text, View } from 'react-native';

import { Button } from '../components/Button';
import { colors, spacing, type } from '../theme/tokens';

interface Props {
  message: string;
  body?: string;
  actionLabel?: string;
  onAction?: () => void;
}

/** FR-8.11: what is empty plus one action. Not an error. */
export function EmptyState({ message, body, actionLabel, onAction }: Props) {
  return (
    <View style={{ alignItems: 'center', padding: spacing.xxl, gap: spacing.sm }}>
      <Text accessibilityRole="header" style={[type.section, { color: colors.text, textAlign: 'center' }]}>
        {message}
      </Text>
      {!!body && <Text style={[type.secondary, { color: colors.secondary, textAlign: 'center' }]}>{body}</Text>}
      {!!actionLabel && !!onAction && <Button label={actionLabel} variant="plain" onPress={onAction} />}
    </View>
  );
}
