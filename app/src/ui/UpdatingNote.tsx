import { Text } from 'react-native';

import { colors, type } from '../theme/tokens';

/** FR-8.5: small header note while cached data refreshes in the background. */
export function UpdatingNote({ visible = true }: { visible?: boolean }) {
  if (!visible) return null;
  return (
    <Text accessibilityLiveRegion="polite" style={[type.caption, { color: colors.tertiary }]}>
      Updating…
    </Text>
  );
}
