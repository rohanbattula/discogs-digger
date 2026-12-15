import { Modal, Text, View } from 'react-native';

import { useAuth } from '../auth/AuthContext';
import { colors, radii, spacing, type } from '../theme/tokens';
import { Button } from './Button';

/** FR-1.5: shown over whatever screen the user is on; nothing is unmounted. */
export function ExpiredModal() {
  const { state, signIn, dismissExpired } = useAuth();
  const visible = state.status === 'expired' && !state.dismissed;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={dismissExpired}>
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: 'rgba(0,0,0,0.6)',
          padding: spacing.xxl,
        }}
      >
        <View
          style={{
            width: '100%',
            maxWidth: 340,
            padding: spacing.xl,
            gap: spacing.sm,
            borderRadius: radii.card,
            backgroundColor: colors.surface,
          }}
        >
          <Text style={[type.section, { color: colors.text, marginBottom: spacing.sm }]}>
            Your Discogs session expired.
          </Text>
          <View testID="expired-sign-in">
            <Button label="Sign in with Discogs" onPress={signIn} />
          </View>
          <View testID="expired-not-now">
            <Button label="Not now" variant="plain" onPress={dismissExpired} />
          </View>
        </View>
      </View>
    </Modal>
  );
}
